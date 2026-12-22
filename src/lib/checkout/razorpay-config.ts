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
 * Magic is the default checkout whenever `NEXT_PUBLIC_RAZORPAY_KEY_ID` is set.
 * `NEXT_PUBLIC_CHECKOUT_PROVIDER=fastrr` switches it off, and every checkout
 * button then behaves as it did before (Fastrr, then Shopify). Even when on,
 * Magic steps aside per click whenever any of its API calls fails, and Fastrr
 * takes the cart.
 */

/** Public by design: Razorpay's Key ID is what identifies the account to the SDK. */
export const RAZORPAY_KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "";

/**
 * `magic` (default) or `fastrr`. Written out in full so Next inlines it into
 * the browser bundle.
 */
export const CHECKOUT_PROVIDER: "magic" | "fastrr" =
  process.env.NEXT_PUBLIC_CHECKOUT_PROVIDER === "fastrr" ? "fastrr" : "magic";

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
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
    /** One Shopify code. Razorpay prices it with Shopify's own rules. */
    coupon_code?: string;
    /**
     * Several codes at once, by their Razorpay coupon names. Razorpay prices
     * these with its own coupon engine, and it takes over from `coupon_code`.
     */
    coupon_codes?: string[];
  };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void };
};

/**
 * One of Magic Checkout's `mx-analytics` events. The fields read here are the
 * only ones used. The payload also carries the shopper's phone, email, name and
 * address, and none of that may be passed on to an analytics tool.
 */
export type MagicAnalyticsEvent = {
  event?: string;
  /** Current total after discounts and shipping, in paise. */
  latestTotal?: number;
  /** shipping_selected: the delivery option's name. */
  name?: string;
  /** payment_initiated: upi, card, netbanking, wallet, emi or cod. */
  paymentMethod?: string;
  /** payment_failed. */
  failureReason?: string;
  /**
   * Seen on checkout_abandoned (2026-12-22):
   * `{ last_step_reached: "methods", time_in_checkout_ms: 17850 }`. Razorpay's
   * docs list a top-level `time_since_open` instead, which was not sent.
   */
  params?: { last_step_reached?: string; time_in_checkout_ms?: number };
};

type RazorpayConstructor = new (options: RazorpayOptions) => {
  open: () => void;
  /** Present on Magic Checkout. Must be called before `open()`. */
  on?: (event: "mx-analytics", listener: (data: MagicAnalyticsEvent) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
    /** Magic Checkout's constructor, kept aside the moment its script loads. */
    __litwallsMagicRazorpay?: RazorpayConstructor;
  }
}

/**
 * Called once Magic Checkout's script has loaded.
 *
 * Razorpay's standard `checkout.js` defines the same `window.Razorpay`. Fastrr
 * loads that script when a shopper reaches its payment step, which replaces the
 * Magic constructor. A later "Buy now" in the same tab would then open a plain
 * payment form with no address step. Keeping the Magic one aside avoids that.
 */
export function rememberMagicConstructor(): void {
  if (typeof window === "undefined" || window.__litwallsMagicRazorpay) return;
  if (typeof window.Razorpay === "function") {
    window.__litwallsMagicRazorpay = window.Razorpay;
  }
}

/** Magic Checkout's constructor, or null until its script has loaded. */
export function magicConstructor(): RazorpayConstructor | null {
  if (typeof window === "undefined") return null;
  return window.__litwallsMagicRazorpay ?? null;
}

/** True once Magic Checkout's script has loaded. */
export function isRazorpayReady(): boolean {
  return magicConstructor() !== null;
}
