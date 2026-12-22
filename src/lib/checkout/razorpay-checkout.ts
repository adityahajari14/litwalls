"use client";

import { GA_MEASUREMENT_ID } from "@/lib/analytics/google-config";
import {
  trackGaAddPaymentInfo,
  trackGaAddShippingInfo,
  trackGaEvent,
} from "@/lib/analytics/google-analytics";
import { trackMetaAddPaymentInfo } from "@/lib/analytics/meta-pixel";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import {
  completeRazorpayCheckout,
  createRazorpayCheckout,
} from "@/lib/checkout/razorpay-actions";
import {
  magicConstructor,
  RAZORPAY_BUSINESS_NAME,
  RAZORPAY_KEY_ID,
  type MagicAnalyticsEvent,
  type RazorpaySuccess,
} from "@/lib/checkout/razorpay-config";
import type { MagicAnalytics } from "@/lib/checkout/razorpay-api";
import type { Cart } from "@/lib/shopify/types";

/** Where the confirmation page finds the order this tab just placed. */
export const RAZORPAY_ORDER_STORAGE_KEY = "litwalls:razorpay-order";

export type StoredRazorpayOrder = {
  orderNumber: string;
  isCod: boolean;
  purchase: PurchaseSummary;
};

function cookie(name: string): string | undefined {
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

/**
 * Attribution context for Razorpay's order call, in the formats its guide
 * shows: the raw `_ga` cookie, the raw `_ga_<id>` session cookie keyed by its
 * own name, Meta's `_fbp` / `_fbc`, and the UTM tags on this page's URL.
 * Absent is fine. (Razorpay's own Meta/GA reporting is off for this store; the
 * site reports Purchase itself.)
 */
function analyticsContext(): MagicAnalytics {
  try {
    const measurementKey = GA_MEASUREMENT_ID?.replace(/^G-/, "");
    const sessionCookie = measurementKey ? `_ga_${measurementKey}` : undefined;
    const session = sessionCookie ? cookie(sessionCookie) : undefined;

    const params = new URLSearchParams(window.location.search);
    const utm: MagicAnalytics["utm"] = {};
    for (const key of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
    ] as const) {
      const value = params.get(key);
      if (value) utm[key] = value;
    }

    return {
      gaId: cookie("_ga"),
      gaSessionIds: sessionCookie && session ? { [sessionCookie]: session } : undefined,
      fbp: cookie("_fbp"),
      fbc: cookie("_fbc"),
      sourceUrl: window.location.href,
      landingPageUrl: window.location.href,
      userAgent: navigator.userAgent,
      utm,
    };
  } catch {
    return {};
  }
}

/**
 * Turns Magic Checkout's own step events into GA4 and Meta funnel events.
 *
 * The InitiateCheckout / begin_checkout before this and the Purchase after it
 * are sent by the site (start-checkout.ts and the confirmation page). This
 * fills in what happens inside Razorpay's popup, which our page cannot see
 * otherwise. Each step is reported once per opening, because Razorpay repeats
 * some of them (a retried payment, an address picked twice).
 *
 * `payment_initiated` is only believed after `payment_page_reached`. Seen on
 * 2026-12-22: with one-page checkout, Razorpay sends it twice for "upi" while
 * the popup is still loading, when it draws the UPI QR code, before the
 * shopper has touched anything. A QR redrawn later (a coupon changing the
 * total, the QR expiring) can still be counted, so add_payment_info slightly
 * overstates real intent to pay.
 *
 * Only amounts and step names are passed on. The payload also holds the
 * shopper's phone, email and address, and those never leave this function.
 * A purchase is never reported from here: Razorpay's docs say not to treat
 * these events as payment confirmation.
 */
function magicFunnelListener(cart: Cart) {
  const seen = new Set<string>();
  const once = (step: string) => (seen.has(step) ? false : (seen.add(step), true));

  return (data: MagicAnalyticsEvent) => {
    try {
      if (!data?.event) return;
      const value =
        typeof data.latestTotal === "number" && data.latestTotal > 0
          ? data.latestTotal / 100
          : Number(cart.cost.totalAmount.amount);

      switch (data.event) {
        // shipping_selected is missing for a returning shopper whose saved
        // address goes straight to payment, so the address step counts too.
        case "shipping_selected":
        case "address_info_submitted":
          if (once("shipping")) {
            trackGaAddShippingInfo(
              cart,
              value,
              data.event === "shipping_selected" && typeof data.name === "string" ? data.name : undefined,
            );
          }
          break;
        case "payment_page_reached":
          seen.add("payment-page");
          break;
        case "payment_initiated":
          if (seen.has("payment-page") && once("payment")) {
            const method = typeof data.paymentMethod === "string" ? data.paymentMethod : "unknown";
            trackGaAddPaymentInfo(cart, value, method);
            trackMetaAddPaymentInfo(cart, value);
          }
          break;
        case "payment_failed":
          trackGaEvent("checkout_payment_failed", {
            reason: String(data.failureReason ?? "unknown").slice(0, 100),
          });
          break;
        case "checkout_abandoned":
          if (once("abandoned")) {
            const ms = data.params?.time_in_checkout_ms;
            trackGaEvent("checkout_abandoned", {
              seconds_open: typeof ms === "number" ? Math.round(ms / 1000) : 0,
              last_step: String(data.params?.last_step_reached ?? "unknown").slice(0, 40),
            });
          }
          break;
      }
    } catch {
      // Analytics must never break the checkout.
    }
  };
}

export type RazorpayOpenResult = { ok: true } | { ok: false; reason: string };

/**
 * Opens Razorpay Magic Checkout for the visitor's cart.
 *
 * Resolves `ok: true` once the overlay is open (the shopper may still close it),
 * or `ok: false` with a reason when nothing opened — the caller then moves on
 * to the next checkout. Once the shopper has paid there is no going back to
 * another checkout, so everything after `handler` fires either lands on the
 * confirmation page or on an explicit "we have your payment" page.
 */
export async function openRazorpayCheckout({
  cart,
  onClose,
}: {
  /** The cart the shopper clicked Checkout on, for the funnel events. */
  cart: Cart;
  onClose?: () => void;
}): Promise<RazorpayOpenResult> {
  const Magic = magicConstructor();
  if (!Magic) return { ok: false, reason: "sdk-not-loaded" };

  const checkout = await createRazorpayCheckout(analyticsContext()).catch(
    () => ({ ok: false, reason: "magic-request-failed" }) as const,
  );
  if (!checkout.ok) return checkout;

  try {
    const razorpay = new Magic({
      key: RAZORPAY_KEY_ID,
      one_click_checkout: true,
      name: RAZORPAY_BUSINESS_NAME,
      order_id: checkout.orderId,
      show_coupons: true,
      // The bundle / gift codes Shopify applied to the cart. Razorpay does not
      // read them off the cart; the SDK applies them as the modal opens.
      ...(checkout.prefill ? { prefill: checkout.prefill } : {}),
      handler: (response: RazorpaySuccess) => {
        void finish(response);
      },
      modal: { ondismiss: () => onClose?.() },
    });
    // Registered before open(), as Razorpay requires. A failure here costs the
    // funnel events, never the checkout.
    try {
      razorpay.on?.("mx-analytics", magicFunnelListener(cart));
    } catch {}
    razorpay.open();
  } catch {
    return { ok: false, reason: "open-threw" };
  }

  return { ok: true };
}

async function finish(response: RazorpaySuccess) {
  const result = await completeRazorpayCheckout(response).catch(
    () => ({ ok: false, reason: "complete-failed" }) as const,
  );

  if (result.ok) {
    try {
      const stored: StoredRazorpayOrder = {
        orderNumber: result.orderNumber,
        isCod: result.isCod,
        purchase: result.purchase,
      };
      sessionStorage.setItem(RAZORPAY_ORDER_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // The order exists either way; the page just has less to show.
    }
    // A full navigation on purpose: the cart cookie was just cleared, and a
    // reload is what makes the cart context forget the posters just bought.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`${window.location.origin}/checkout/complete?rzp=1`);
    return;
  }

  // Paid, but we could not confirm the order with Razorpay. The reference is
  // what support needs; the shopper must never be left on a dead overlay.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(
    `${window.location.origin}/checkout/complete?rzp=pending&ref=${encodeURIComponent(
      response.razorpay_payment_id || response.razorpay_order_id,
    )}`,
  );
}
