"use server";

import type { PurchaseSummary } from "@/lib/analytics/purchase";
import {
  completeMagicCheckout,
  createMagicCheckoutId,
  createMagicOrderId,
  fetchPayment,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  RazorpayError,
  razorpayApiConfigured,
  verifyPaymentSignature,
  type MagicAnalytics,
  type MagicCartItem,
} from "@/lib/checkout/razorpay-api";
import { shopifyVariantId } from "@/lib/checkout/fastrr-cart";
import { giftNeedsPhotos } from "@/lib/offers";
import {
  artlessCustomLines,
  clearCartId,
  getCart,
  removeCartLines,
  syncCartDiscounts,
} from "@/lib/shopify/cart";
import type { Cart } from "@/lib/shopify/types";

export type RazorpayCheckoutResult =
  | {
      ok: true;
      orderId: string;
      /** The one Shopify code the cart earned, for `prefill.coupon_code`. */
      couponCode: string | null;
    }
  /** `reason` is for logging. The caller moves on to the next checkout. */
  | { ok: false; reason: string };

export type RazorpayCompletionResult =
  | {
      ok: true;
      /** Shopify's display number, e.g. "#1003". */
      orderNumber: string;
      isCod: boolean;
      purchase: PurchaseSummary;
    }
  | { ok: false; reason: string };

function numericId(gid: string): number | null {
  const id = gid.split("/").pop()?.split("?")[0] ?? "";
  return /^\d+$/.test(id) ? Number(id) : null;
}

/** Shopify's cart token: the part of the Storefront GID after `Cart/`, key included. */
function cartToken(cart: Cart): string | null {
  return cart.id.split("/Cart/")[1] ?? null;
}

function magicItems(cart: Cart): MagicCartItem[] | null {
  const items: MagicCartItem[] = [];

  for (const line of cart.lines.nodes) {
    const variantId = numericId(line.merchandise.id);
    const productId = numericId(line.merchandise.product.id);
    if (!variantId || !productId) return null;

    items.push({
      id: variantId,
      quantity: line.quantity,
      product_id: productId,
      variant_id: variantId,
      // Custom artwork and the gift marker travel as line properties, which
      // Razorpay copies onto the Shopify order line.
      properties: Object.fromEntries(
        line.attributes.map(({ key, value }) => [key, value]),
      ),
    });
  }

  return items;
}

/**
 * Steps 1–2 of the Magic flow: register the Shopify cart with Razorpay and get
 * the order id its SDK opens.
 *
 * The cart is read from the visitor's own cookie rather than accepted from the
 * browser, so what Razorpay prices is what Shopify is holding. Razorpay reads
 * the cart from Shopify itself; we only point it there.
 *
 * Never throws. Every failure is a reason to try the next checkout instead.
 */
export async function createRazorpayCheckout(
  analytics?: MagicAnalytics,
): Promise<RazorpayCheckoutResult> {
  if (!razorpayApiConfigured()) return { ok: false, reason: "api-not-configured" };

  try {
    let cart = await getCart();
    if (!cart || cart.lines.nodes.length === 0) return { ok: false, reason: "empty-cart" };

    // Same housekeeping as every checkout: bundle codes settled, coupons left
    // for Razorpay's own coupon screen, and a gift nobody gave photos for
    // dropped because it cannot be printed.
    cart = await syncCartDiscounts(cart);
    const unprintedGift = giftNeedsPhotos(cart);
    if (unprintedGift) cart = await removeCartLines(cart.id, [unprintedGift.id]);

    if (cart.lines.nodes.length === 0) return { ok: false, reason: "empty-cart" };
    if (Number(cart.cost.totalAmount.amount) <= 0) return { ok: false, reason: "zero-total" };
    if (artlessCustomLines(cart).length > 0) return { ok: false, reason: "custom-no-artwork" };

    // Razorpay does not apply the codes on the Shopify cart by itself: the one
    // code the cart earned is handed to its SDK as `prefill.coupon_code`. It
    // takes ONE code, so a cart holding two (a bundle and the free gift) could
    // not be priced as the cart shows it. Fastrr carries those instead.
    const codes = cart.discountCodes
      .filter((discount) => discount.applicable)
      .map((discount) => discount.code);
    if (codes.length > 1) return { ok: false, reason: "multiple-codes" };

    const token = cartToken(cart);
    const items = magicItems(cart);
    if (!token || !items) return { ok: false, reason: "unparseable-ids" };

    const checkoutId = await createMagicCheckoutId({
      token,
      note: null,
      attributes: {},
      items,
    });

    // Analytics context is a nicety; a rejected shape must not cost the sale.
    const orderId = await createMagicOrderId(checkoutId, analytics).catch((error) => {
      if (!analytics) throw error;
      console.error("Razorpay order id failed with analytics, retrying without", error);
      return createMagicOrderId(checkoutId);
    });

    if (!isRazorpayOrderId(orderId)) {
      console.error("Razorpay returned an unexpected order id format:", orderId);
    }
    return { ok: true, orderId, couponCode: codes[0] ?? null };
  } catch (error) {
    if (error instanceof RazorpayError) {
      console.error(`Razorpay Magic Checkout failed (${error.status}):`, error.body);
    } else {
      console.error("Razorpay Magic Checkout failed", error);
    }
    return { ok: false, reason: "magic-request-failed" };
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Step 5: the shopper paid, so ask Razorpay to create the Shopify order.
 *
 * The signature is checked first. The browser can claim anything; only a
 * signature made with our Key Secret proves Razorpay confirmed this payment on
 * this order. Retried a couple of times because the shopper has already paid
 * by now, and a blip here is the worst place for one.
 */
export async function completeRazorpayCheckout(response: {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}): Promise<RazorpayCompletionResult> {
  const paymentId = response?.razorpay_payment_id;
  const orderId = response?.razorpay_order_id;

  if (!isRazorpayPaymentId(paymentId) || !isRazorpayOrderId(orderId)) {
    return { ok: false, reason: "bad-ids" };
  }
  // A signature that is there but wrong is a forgery. One that is missing is
  // not proof of anything either way (it is not documented whether COD hands
  // one over), so the payment itself is read: it must belong to this order and
  // must not have failed. If Razorpay cannot be reached for that read, a valid
  // signature alone is enough: the shopper has already paid.
  const signature = response.razorpay_signature;
  const signed = Boolean(signature) && verifyPaymentSignature(orderId, paymentId, signature);
  if (signature && !signed) {
    console.error(`Razorpay signature mismatch for ${orderId} / ${paymentId}`);
    return { ok: false, reason: "bad-signature" };
  }

  const payment = await fetchPayment(paymentId);
  if (payment && (payment.order_id !== orderId || payment.status === "failed")) {
    console.error(
      `Razorpay payment ${paymentId} does not back ${orderId}: order ${payment.order_id}, status ${payment.status}`,
    );
    return { ok: false, reason: "payment-not-valid" };
  }
  if (!payment && !signed) return { ok: false, reason: "unverifiable" };

  // Read before the cart is retired: it is where the line names come from.
  const cart = await getCart().catch(() => null);

  let completion;
  for (let attempt = 1; ; attempt++) {
    try {
      completion = await completeMagicCheckout(paymentId, orderId);
      break;
    } catch (error) {
      console.error(`Razorpay complete failed (attempt ${attempt}) for ${orderId}`, error);
      if (attempt >= 3) return { ok: false, reason: "complete-failed" };
      await sleep(1000 * attempt);
    }
  }

  // Paid and ordered: the cart has done its job.
  await clearCartId().catch(() => {});

  const shipping = (completion.shipping_fee ?? 0) / 100;
  const coupon =
    (completion.promotions ?? [])
      .map((promotion) => promotion.code)
      .filter(Boolean)
      .join("+") || null;

  return {
    ok: true,
    orderNumber: completion.order_id,
    isCod: completion.payment_method === "cod" || (completion.cod_fee ?? 0) > 0,
    purchase: {
      // The Shopify order id: the Purchase eventID / GA4 transaction_id.
      orderId: String(completion.id),
      value: completion.total_amount / 100,
      currency: "INR",
      shipping,
      coupon,
      items: (cart?.lines.nodes ?? []).map((line) => {
        const variantId = shopifyVariantId(line.merchandise.id);
        const { product, title } = line.merchandise;
        return {
          variantGid: variantId
            ? `gid://shopify/ProductVariant/${variantId}`
            : line.merchandise.id,
          name: product.title,
          variant: title && title !== "Default Title" ? title : "",
          price: Number(line.cost.totalAmount.amount) / line.quantity,
          quantity: line.quantity,
        };
      }),
    },
  };
}
