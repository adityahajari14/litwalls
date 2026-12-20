"use client";

import Script from "next/script";

import {
  isRazorpayConfigured,
  RAZORPAY_SCRIPT_URL,
} from "@/lib/checkout/razorpay-config";

/**
 * Loads Razorpay's Magic Checkout SDK.
 *
 * Renders nothing unless `NEXT_PUBLIC_CHECKOUT_PROVIDER=magic` and the key is set, so an
 * unconfigured environment carries none of this weight. `afterInteractive` for
 * the same reason as the Fastrr script: it must be ready by the time someone
 * taps "Buy now", and `lazyOnload` can land after that on an image-heavy page.
 */
export function RazorpayScript() {
  if (!isRazorpayConfigured()) return null;
  return <Script src={RAZORPAY_SCRIPT_URL} strategy="afterInteractive" />;
}
