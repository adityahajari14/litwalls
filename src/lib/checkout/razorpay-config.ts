/**
 * Razorpay Magic Checkout — the browser-safe half of the configuration.
 *
 * Magic Checkout is Razorpay's hosted checkout for Shopify stores. Unlike
 * Fastrr it does not take our prices or discounts as input: Razorpay reads the
 * Shopify cart itself (so Shopify stays the price authority), shows its own
 * address / COD / coupon / payment screens, and creates the Shopify order when
 * we tell it the payment succeeded. The flow:
 *
 *   1. Our server asks Razorpay for a checkout id for the Shopify cart, then an
 *      order id for that (lib/checkout/razorpay-actions).
 *   2. The browser opens Razorpay's SDK for that order id
 *      (lib/checkout/razorpay-checkout).
 *   3. On success the SDK's handler calls our server, which verifies the
 *      signature and calls Razorpay's "complete" endpoint, which creates the
 *      order in Shopify.
 *
 * Magic is used only when `NEXT_PUBLIC_CHECKOUT_PROVIDER=magic` AND
 * `NEXT_PUBLIC_RAZORPAY_KEY_ID` is set. Anything else (the default) and every
 * checkout button behaves as it did before (Fastrr, then Shopify). Even when
 * on, Magic steps aside per click whenever any of its API calls fails.
 */

/** Public by design: Razorpay's Key ID is what identifies the account to the SDK. */
export const RAZORPAY_KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "";

/**
 * `fastrr` (default) or `magic`. Written out in full so Next inlines it into
 * the browser bundle.
 */
export const CHECKOUT_PROVIDER: "magic" | "fastrr" =
  process.env.NEXT_PUBLIC_CHECKOUT_PROVIDER === "magic" ? "magic" : "fastrr";

export const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/magic-checkout.js";

/** Shown at the top of Razorpay's form. */
export const RAZORPAY_BUSINESS_NAME = "Litwalls";

export function isRazorpayConfigured(): boolean {
  return CHECKOUT_PROVIDER === "magic" && RAZORPAY_KEY_ID.length > 0;
}

/** What the SDK hands to `handler` after a successful payment. */
export type RazorpaySuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayOptions = {
  key: string;
  /** Must be true, or the SDK opens Standard Checkout instead of Magic. */
  one_click_checkout: true;
  name: string;
  order_id: string;
  show_coupons?: boolean;
  prefill?: { name?: string; email?: string; contact?: string; coupon_code?: string };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

/** True once Razorpay's script has attached its constructor to `window`. */
export function isRazorpayReady(): boolean {
  return typeof window !== "undefined" && typeof window.Razorpay === "function";
}
