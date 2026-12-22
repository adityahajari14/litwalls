"use server";

import { headers } from "next/headers";

import {
  createCheckoutToken,
  fastrrApiConfigured,
} from "@/lib/checkout/fastrr-api";
import { fastrrEligibility } from "@/lib/checkout/fastrr-cart";
import { cartForBrowser } from "@/lib/gift-code";
import {
  CART_ATTRIBUTE,
  DISCOUNT_ATTRIBUTE,
  returnUrl,
} from "@/lib/checkout/fastrr-return";
import { giftNeedsPhotos } from "@/lib/offers";
import {
  getCart,
  removeGiftLines,
  syncCartDiscounts,
  withoutUnearnedGift,
} from "@/lib/shopify/cart";
import { SITE_URL } from "@/lib/site";

export type FastrrCheckoutResult =
  | { ok: true; token: string; orderId: string }
  /** `reason` is for logging. The caller sends the shopper to Shopify. */
  | { ok: false; reason: string };

/** Where Fastrr should send the shopper back to: this deployment, not always prod. */
async function requestOrigin(): Promise<string> {
  // Next rejects a Server Action whose Origin doesn't match its Host, so by
  // the time this runs the header is this app's own origin — which is what
  // makes a local or preview checkout return to itself rather than to prod.
  const origin = (await headers()).get("origin");
  return origin && /^https?:\/\/[^/]+$/.test(origin) ? origin : SITE_URL;
}

/**
 * Step 2 of the Fastrr flow: sign the visitor's cart and get a checkout token.
 *
 * The cart is read here from the visitor's own cookie rather than accepted
 * from the browser, so the prices and the discount that get signed are the
 * ones Shopify is holding — never ones a client claimed.
 *
 * Never throws. Every failure is a reason to use Shopify's checkout instead.
 */
export async function createFastrrCheckout(): Promise<FastrrCheckoutResult> {
  if (!fastrrApiConfigured()) return { ok: false, reason: "api-not-configured" };

  try {
    let cart = await getCart();
    if (!cart) return { ok: false, reason: "empty-cart" };

    // Coupons are entered at checkout. A code still on the cart from before
    // that (one typed in the old cart) comes off here, or it would reach
    // Fastrr inside the fixed discount where it can't be removed.
    cart = await withoutUnearnedGift(await syncCartDiscounts(cart));

    // The cart asks for the gift's photos before checkout; a shopper who went
    // on without them has chosen not to have it, and it cannot be printed.
    const unprintedGift = giftNeedsPhotos(cart);
    if (unprintedGift) cart = await removeGiftLines(cart, [unprintedGift]);

    const eligibility = fastrrEligibility(cartForBrowser(cart));
    if (!eligibility.eligible) {
      return { ok: false, reason: eligibility.reason };
    }

    const { token, orderId } = await createCheckoutToken({
      cartData: eligibility.cartData,
      // The order webhook reads the cart back to recover line attributes
      // (custom artwork, the gift marker). Sent twice — see fastrr-return.ts.
      // The discount names ride along too, for the order: when the savings
      // travel inside the item prices Fastrr has no coupon to report.
      customAttributes: {
        [CART_ATTRIBUTE]: cart.id,
        ...(eligibility.discountLabel
          ? { [DISCOUNT_ATTRIBUTE]: eligibility.discountLabel }
          : {}),
      },
      redirectUrl: returnUrl(await requestOrigin(), cart.id),
    });

    return { ok: true, token, orderId };
  } catch (error) {
    console.error("Fastrr checkout token failed", error);
    return { ok: false, reason: "token-request-failed" };
  }
}
