"use server";

import { reportPurchaseToMeta } from "@/lib/analytics/meta-capi";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import {
  completeMagicCheckout,
  fetchOrderPayments,
  fetchPayment,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  razorpayApiConfigured,
  verifyPaymentSignature,
  type MagicAnalytics,
} from "@/lib/checkout/razorpay-api";
import {
  createOrder,
  logRazorpayFailure,
  numericId,
  registerCart,
  shopifyCode,
  type RazorpayCheckoutResult,
  type RegisteredCart,
} from "@/lib/checkout/razorpay-order";
import { GIFT_DISCOUNT_ALIAS, giftNeedsPhotos } from "@/lib/offers";
import {
  clearCartId,
  getCart,
  removeGiftLines,
  syncCartDiscounts,
  withoutUnearnedGift,
} from "@/lib/shopify/cart";
import { GIFT_CODE } from "@/lib/gift-code";

export type RazorpayCompletionResult =
  | {
      ok: true;
      /** Shopify's display number, e.g. "#1003". */
      orderNumber: string;
      isCod: boolean;
      purchase: PurchaseSummary;
    }
  | { ok: false; reason: string };

/**
 * Creates the Razorpay order when the shopper taps Checkout.
 *
 * With `registered` (the cart drawer registered this very cart while it was
 * being read, see api/checkout/prepare) only the order is left to make.
 * Without it, or if Razorpay no longer takes it, every step happens here.
 *
 * The cart is read from the visitor's own cookie rather than accepted from the
 * browser, so what Razorpay prices is what Shopify is holding. Razorpay reads
 * the cart from Shopify itself; we only point it there.
 *
 * Never throws. Every failure is a reason to use Shopify's checkout instead.
 */
export async function createRazorpayCheckout(
  analytics?: MagicAnalytics,
  registered?: RegisteredCart | null,
): Promise<RazorpayCheckoutResult> {
  if (!razorpayApiConfigured()) return { ok: false, reason: "api-not-configured" };

  if (typeof registered?.checkoutId === "string") {
    try {
      return await createOrder(registered, analytics);
    } catch (error) {
      logRazorpayFailure(error);
    }
  }

  try {
    let cart = await getCart();
    if (!cart || cart.lines.nodes.length === 0) return { ok: false, reason: "empty-cart" };

    // Same housekeeping as every checkout: bundle codes settled, coupons left
    // for Razorpay's own coupon screen, and a gift nobody gave photos for
    // dropped because it cannot be printed.
    cart = await withoutUnearnedGift(await syncCartDiscounts(cart));
    const unprintedGift = giftNeedsPhotos(cart);
    if (unprintedGift) cart = await removeGiftLines(cart, [unprintedGift]);

    const result = await registerCart(cart);
    return result.ok ? await createOrder(result, analytics) : result;
  } catch (error) {
    logRazorpayFailure(error);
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
  razorpay_payment_id?: string;
  razorpay_order_id: string;
  razorpay_signature?: string;
}): Promise<RazorpayCompletionResult> {
  const orderId = response?.razorpay_order_id;
  if (!isRazorpayOrderId(orderId)) return { ok: false, reason: "bad-ids" };

  // No payment id: read it off the order instead (the newest one that did not
  // fail). Without one `complete` cannot create the Shopify order.
  let paymentId = response.razorpay_payment_id;
  if (!isRazorpayPaymentId(paymentId)) {
    const payments = await fetchOrderPayments(orderId);
    paymentId = payments?.find((payment) => payment.status !== "failed")?.id;
    console.warn(`Razorpay handler gave no payment id for ${orderId}; order lists ${paymentId ?? "none"}`);
  }
  if (!isRazorpayPaymentId(paymentId)) return { ok: false, reason: "bad-ids" };
  // A signature that is there but wrong is a forgery. One that is missing is
  // not proof of anything either way (it is not documented whether COD hands
  // one over), so the payment itself is read: it must belong to this order and
  // must not have failed. If Razorpay cannot be reached for that read, a valid
  // signature alone is enough: the shopper has already paid.
  const signature = response.razorpay_signature;
  const signed = signature ? verifyPaymentSignature(orderId, paymentId, signature) : false;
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
      // Razorpay's order lists a coupon under the name it was applied by, so
      // expect the same here (not yet seen on a completed order).
      .map((code) => shopifyCode(code!))
      // The gift code is kept out of the browser, and this summary goes there
      // (and on to GA4) — so it is reported by its alias.
      .map((code) => (code.toUpperCase() === GIFT_CODE ? GIFT_DISCOUNT_ALIAS : code))
      .join("+") || null;

  const purchase: PurchaseSummary = {
    // The Shopify order id: the Purchase eventID / GA4 transaction_id.
    orderId: String(completion.id),
    value: completion.total_amount / 100,
    currency: "INR",
    shipping,
    coupon,
    items: (cart?.lines.nodes ?? []).map((line) => {
      const variantId = numericId(line.merchandise.id);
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
  };

  // The server-side copy of the browser's Purchase, sent after this response.
  // Same event id, so Meta counts the order once.
  await reportPurchaseToMeta(purchase, {
    email: payment?.email,
    phone: payment?.contact,
  }).catch(() => {});

  return {
    ok: true,
    orderNumber: completion.order_id,
    isCod: completion.payment_method === "cod" || (completion.cod_fee ?? 0) > 0,
    purchase,
  };
}
