"use client";

import { withGaLinker } from "@/lib/analytics/ga-linker";
import { trackGaBeginCheckout } from "@/lib/analytics/google-analytics";
import { trackMetaInitiateCheckout } from "@/lib/analytics/meta-pixel";
import { setCheckoutOpening } from "@/lib/checkout/opening";
import { openRazorpayCheckout } from "@/lib/checkout/razorpay-checkout";
import { isRazorpayConfigured, isRazorpayReady } from "@/lib/checkout/razorpay-config";
import type { Cart } from "@/lib/shopify/types";

/**
 * The one place checkout starts, for the cart drawer and both "Buy now"
 * buttons.
 *
 * Every cart goes to Razorpay Magic Checkout. Only when that can't open (its
 * script was blocked, or one of its API calls failed) does the click carry on
 * to Shopify's own checkout, so a Razorpay problem never leaves the shopper
 * with a dead button.
 */

export type CheckoutOutcome = {
  /** Which checkout the shopper was actually sent to. */
  via: "razorpay" | "shopify";
  /** Why Razorpay was skipped — for logging, never shown to shoppers. */
  reason?: string;
};

/** Why Razorpay was skipped, in words. */
const REASONS: Record<string, string> = {
  "not-configured": "NEXT_PUBLIC_RAZORPAY_KEY_ID is empty.",
  "sdk-not-loaded":
    "Razorpay's Magic Checkout script has not loaded. Check for a blocked CDN or an ad blocker.",
  "api-not-configured": "RAZORPAY_KEY_SECRET is not set on the server.",
  "magic-request-failed":
    "A Razorpay Magic Checkout API call failed (the server log has the response). A 401 means Razorpay " +
    "has not linked this Shopify store to the Razorpay account for headless checkout.",
  "multiple-codes": "The cart holds more codes than Razorpay can stack (3).",
  "extra-bundles":
    "The cart still holds more bundle codes than one order can have, which Razorpay would not all apply.",
  "empty-cart": "Cart is empty.",
  "custom-no-artwork": "A custom poster in the cart has no artwork.",
  "unparseable-ids": "A cart line's Shopify ids could not be read.",
  "zero-total": "Cart total is ₹0, so there is no payment for Razorpay to take.",
  "open-threw": "Razorpay's checkout threw while opening.",
};

/**
 * Records the decision so it can be inspected: logged in development, and
 * always left on `window.__litwallsCheckout`, which turns "checkout went to the
 * wrong place" in production into one line in a console.
 */
function record(outcome: CheckoutOutcome): CheckoutOutcome {
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__litwallsCheckout = outcome;
  }

  if (process.env.NODE_ENV === "development") {
    const why = outcome.reason ? `: ${REASONS[outcome.reason] ?? outcome.reason}` : "";
    console.info(`[checkout] → ${outcome.via}${why}`);
  }

  return outcome;
}

function goToShopify(cart: Cart, reason?: string): CheckoutOutcome {
  // Logged first, navigated second — a console line written after
  // `window.location.href` is assigned is a console line nobody ever reads.
  const outcome = record({ via: "shopify", reason });
  window.location.href = withGaLinker(cart.checkoutUrl);
  return outcome;
}

export async function startCheckout(
  cart: Cart,
  {
    onClose,
  }: {
    /** Fired when the shopper closes Razorpay's overlay without paying. */
    onClose?: () => void;
  } = {},
): Promise<CheckoutOutcome> {
  // Fired for both destinations, before either, so the funnel doesn't move
  // with the checkout.
  trackMetaInitiateCheckout(cart);
  trackGaBeginCheckout(cart);

  // Stays up through the move to Shopify. Razorpay takes it down once open.
  setCheckoutOpening(true);

  if (!isRazorpayConfigured()) return goToShopify(cart, "not-configured");
  if (!isRazorpayReady()) return goToShopify(cart, "sdk-not-loaded");

  const magic = await openRazorpayCheckout({ cart, onClose }).catch(
    () => ({ ok: false, reason: "magic-request-failed" }) as const,
  );
  return magic.ok ? record({ via: "razorpay" }) : goToShopify(cart, magic.reason);
}
