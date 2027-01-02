"use client";

import {
  trackGaAddPaymentInfo,
  trackGaAddShippingInfo,
  trackGaEvent,
} from "@/lib/analytics/google-analytics";
import { trackMetaAddPaymentInfo } from "@/lib/analytics/meta-pixel";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import { analyticsContext } from "@/lib/checkout/analytics-context";
import { setCheckoutOpening } from "@/lib/checkout/opening";
import { takePreparedCart } from "@/lib/checkout/prepare-checkout";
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
import type { Cart } from "@/lib/shopify/types";

/** Where the confirmation page finds the order this tab just placed. */
export const RAZORPAY_ORDER_STORAGE_KEY = "litwalls:razorpay-order";

export type StoredRazorpayOrder = {
  orderNumber: string;
  isCod: boolean;
  purchase: PurchaseSummary;
};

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

  // The cart drawer has usually registered the cart by now, which leaves only
  // the order to make.
  const registered = await takePreparedCart(cart);
  const checkout = await createRazorpayCheckout(analyticsContext(), registered).catch(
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
      modal: {
        ondismiss: () => {
          setCheckoutOpening(false);
          onClose?.();
        },
      },
    });
    // Registered before open(), as Razorpay requires. A failure here costs the
    // funnel events, never the checkout.
    try {
      const report = magicFunnelListener(cart);
      razorpay.on?.("mx-analytics", (data) => {
        setCheckoutOpening(false);
        report(data);
      });
    } catch {}
    razorpay.open();
    // Our "opening" screen stays under Razorpay's window until that reports in,
    // so the cart never flashes back. This is for when it reports nothing.
    setTimeout(() => setCheckoutOpening(false), 4000);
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
