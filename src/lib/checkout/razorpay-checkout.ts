"use client";

import { GA_MEASUREMENT_ID } from "@/lib/analytics/google-config";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import {
  completeRazorpayCheckout,
  createRazorpayCheckout,
} from "@/lib/checkout/razorpay-actions";
import {
  magicConstructor,
  RAZORPAY_BUSINESS_NAME,
  RAZORPAY_KEY_ID,
  type RazorpaySuccess,
} from "@/lib/checkout/razorpay-config";
import type { MagicAnalytics } from "@/lib/checkout/razorpay-api";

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
  onClose,
}: {
  onClose?: () => void;
} = {}): Promise<RazorpayOpenResult> {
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
