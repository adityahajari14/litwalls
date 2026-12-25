"use server";

import { reportPurchaseToMeta } from "@/lib/analytics/meta-capi";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import {
  completeMagicCheckout,
  createMagicCheckoutId,
  createMagicOrderId,
  fetchOrderPayments,
  fetchPayment,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  RazorpayError,
  razorpayApiConfigured,
  verifyPaymentSignature,
  type MagicAnalytics,
  type MagicCartItem,
} from "@/lib/checkout/razorpay-api";
import { joinParts } from "@/lib/joined-lines";
import {
  appliedBundles,
  GIFT_DISCOUNT_ALIAS,
  giftNeedsPhotos,
  hasExtraBundles,
  isGiftLine,
  SINGLE_BUNDLES,
  SPLIT_BUNDLES,
} from "@/lib/offers";
import { bundleLadderFor } from "@/lib/bundle-ladder.mjs";
import {
  artlessCustomLines,
  clearCartId,
  getCart,
  removeGiftLines,
  syncCartDiscounts,
  withoutUnearnedGift,
} from "@/lib/shopify/cart";
import { GIFT_CODE } from "@/lib/gift-code";
import type { Cart } from "@/lib/shopify/types";

export type RazorpayCheckoutResult =
  | {
      ok: true;
      orderId: string;
      /** The codes the cart earned, in the form the SDK's `prefill` takes. */
      prefill: { coupon_code: string } | { coupon_codes: string[] } | null;
    }
  /** `reason` is for logging. The caller moves on to Shopify's checkout. */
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

/**
 * Razorpay's names for our Shopify codes, where they differ.
 *
 * Razorpay copies each Shopify discount into its own coupon engine and names
 * the copy after the discount's TITLE in capitals, not after its code. These
 * four have titles that differ from their codes; every other code (split
 * bundles, the gift) is titled with the code itself. If a discount's title in
 * Shopify changes, Razorpay's name changes with it and this map must follow
 * (Razorpay → Magic Checkout → Coupons → All Coupons shows the names).
 */
const RAZORPAY_COUPON_NAMES: Record<string, string> = {
  BUY4GET3FREE: "BUY 4 GET 3 FREE (SINGLE POSTERS)",
  BUY5GET5FREE: "BUY 5 GET 5 FREE (SINGLE POSTERS)",
  BUY6GET12FREE: "BUY 6 GET 12 FREE (SINGLE POSTERS)",
  BUY10GET26FREE: "BUY 10 GET 26 FREE (SINGLE POSTERS)",
  // Razorpay names a coupon after the Shopify title it had when Razorpay first
  // synced it, and does not follow a later rename: renaming the gift's title
  // to "FREE PHOTO PRINTS" left Razorpay's coupon named after the code, and
  // sending the new name dropped the gift (verified live 2026-12-22). So the
  // gift goes by the name Razorpay actually has, which is the code itself.
  [GIFT_CODE]: GIFT_CODE,
};

/** Razorpay's name back to our Shopify code; anything else comes back as it is. */
function shopifyCode(razorpayCode: string): string {
  const name = razorpayCode.toUpperCase();
  const entry = Object.entries(RAZORPAY_COUPON_NAMES).find(([, value]) => value === name);
  return entry ? entry[0] : razorpayCode;
}

/**
 * How the cart's codes are handed to the SDK. Verified in the live overlay
 * (2026-12-22, single poster bundles on their own 2026-12-25):
 *
 * - A code Razorpay has under the same name (the split bundles) goes in
 *   `coupon_code` when it is the only one.
 * - A single poster bundle goes in `coupon_codes` under Razorpay's name even
 *   when it is the only one. Sent as its Shopify code, Razorpay applies it
 *   outside its own coupon engine, and a coupon the shopper then types
 *   (LITFAM15) replaces the bundle instead of adding to it. By name the total
 *   can be a few paise over the cart's, as with several codes below.
 * - Several codes (a single poster bundle, a split set bundle and the free
 *   gift; see BUNDLE_LIMIT in offers.ts, so never more than three) go in `coupon_codes` under Razorpay's names. That
 *   list overrides `coupon_code`, and only finds coupons by Razorpay's
 *   names. Razorpay's own engine prices it, and its buy-X-get-Y comes out a
 *   few paise under Shopify's (₹446.94 instead of ₹447 for 3 free ₹149
 *   posters). The bundle and gift coupons are set to combine with each other
 *   there, and "Let users combine coupons" is on.
 *
 * `undefined` means the codes can't be handed over, and the cart goes to
 * Shopify's checkout instead.
 */
function couponPrefill(
  codes: string[],
): { coupon_code: string } | { coupon_codes: string[] } | null | undefined {
  if (codes.length === 0) return null;
  // Everything in the map goes by name, even alone: the bundles so that a typed
  // coupon can stack with them, the gift as it always has.
  if (codes.length === 1 && !(codes[0].toUpperCase() in RAZORPAY_COUPON_NAMES)) {
    return { coupon_code: codes[0] };
  }
  // Razorpay's stack limit is 4, which leaves room for a coupon typed there.
  if (codes.length > 3) return undefined;
  return {
    coupon_codes: codes.map((code) => RAZORPAY_COUPON_NAMES[code.toUpperCase()] ?? code),
  };
}

/** Shopify's cart token: the part of the Storefront GID after `Cart/`, key included. */
function cartToken(cart: Cart): string | null {
  return cart.id.split("/Cart/")[1] ?? null;
}

/**
 * The cart's lines as Razorpay takes them. Lines that are the same poster with
 * the same properties become one: Shopify can hold them apart (a buy-X-get-Y
 * splits a line, and so does making two lines alike in the cart), and Razorpay
 * miscounts bundles on repeated variants.
 */
function magicItems(cart: Cart): MagicCartItem[] | null {
  const items = new Map<string, MagicCartItem>();

  for (const line of cart.lines.nodes) {
    const variantId = numericId(line.merchandise.id);
    const productId = numericId(line.merchandise.product.id);
    if (!variantId || !productId) return null;

    const properties = line.attributes.map(({ key, value }) => [key, value] as const);
    const key = JSON.stringify([variantId, [...properties].sort()]);
    const same = items.get(key);
    if (same) {
      same.quantity += line.quantity;
      continue;
    }

    items.set(key, {
      id: variantId,
      quantity: line.quantity,
      product_id: productId,
      variant_id: variantId,
      // Custom artwork and the gift marker travel as line properties, which
      // Razorpay copies onto the Shopify order line.
      properties: Object.fromEntries(properties),
    });
  }

  return [...items.values()];
}

/**
 * The variants on several lines that an applied discount covers: the same
 * poster with and without a border, two custom posters of one size, or the
 * free gift beside a paid pack of the same prints.
 *
 * Razorpay's coupon engine gives the free quantity once per line, so these
 * carts were charged far too little: seven custom posters under buy 4 get 3
 * came to ₹0 instead of ₹316 (2026-12-26). A repeat that no discount covers is
 * priced right and stays as it is.
 *
 * Sending a single poster bundle as its Shopify code also prices it right
 * without joining, but then a coupon typed at checkout (LITFAM15) replaces the
 * bundle instead of adding to it.
 */
function repeatedVariants(cart: Cart, items: MagicCartItem[]): Set<number> {
  const bundles = appliedBundles(cart);
  const single = bundles.some((bundle) => SINGLE_BUNDLES.includes(bundle));
  const split = bundles.some((bundle) => SPLIT_BUNDLES.includes(bundle));

  const repeated = new Set<number>();
  for (const line of cart.lines.nodes) {
    const variantId = numericId(line.merchandise.id);
    if (!variantId || items.filter((item) => item.variant_id === variantId).length < 2) continue;
    const ladder = bundleLadderFor(line.merchandise.product);
    if (isGiftLine(line) || (single && ladder === "single") || (split && ladder === "split")) {
      repeated.add(variantId);
    }
  }
  return repeated;
}

/** `items` with each repeated variant on one line, its parts noted on it (joined-lines.ts). */
function joinRepeats(items: MagicCartItem[], repeated: Set<number>): MagicCartItem[] {
  return items.flatMap((item, index) => {
    if (!repeated.has(item.variant_id)) return [item];
    const parts = items.filter((other) => other.variant_id === item.variant_id);
    if (parts[0] !== items[index]) return []; // Went into the first one.
    return [
      {
        ...item,
        quantity: parts.reduce((sum, part) => sum + part.quantity, 0),
        properties: joinParts(parts),
      },
    ];
  });
}

/**
 * Steps 1–2 of the Magic flow: register the Shopify cart with Razorpay and get
 * the order id its SDK opens.
 *
 * The cart is read from the visitor's own cookie rather than accepted from the
 * browser, so what Razorpay prices is what Shopify is holding. Razorpay reads
 * the cart from Shopify itself; we only point it there.
 *
 * Never throws. Every failure is a reason to use Shopify's checkout instead.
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
    cart = await withoutUnearnedGift(await syncCartDiscounts(cart));
    const unprintedGift = giftNeedsPhotos(cart);
    if (unprintedGift) cart = await removeGiftLines(cart, [unprintedGift]);

    if (cart.lines.nodes.length === 0) return { ok: false, reason: "empty-cart" };
    if (Number(cart.cost.totalAmount.amount) <= 0) return { ok: false, reason: "zero-total" };
    if (artlessCustomLines(cart).length > 0) return { ok: false, reason: "custom-no-artwork" };

    // Only when the sync above failed. Razorpay would drop the extra bundle and
    // charge more than the cart shows.
    if (hasExtraBundles(cart)) return { ok: false, reason: "extra-bundles" };

    const codes = cart.discountCodes
      .filter((discount) => discount.applicable)
      .map((discount) => discount.code);
    const token = cartToken(cart);
    const lines = magicItems(cart);
    if (!token || !lines) return { ok: false, reason: "unparseable-ids" };

    const items = joinRepeats(lines, repeatedVariants(cart, lines));
    const prefill = couponPrefill(codes);
    if (prefill === undefined) return { ok: false, reason: "multiple-codes" };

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
    return { ok: true, orderId, prefill };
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
