"use client";

import Script from "next/script";

import {
  isRazorpayConfigured,
  RAZORPAY_SCRIPT_URL,
  rememberMagicConstructor,
} from "@/lib/checkout/razorpay-config";

/**
 * Loads Razorpay's Magic Checkout SDK.
 *
 * Renders nothing when the key is unset, so an unconfigured environment carries
 * none of this weight. `afterInteractive`, because it must be ready by the time
 * someone taps "Buy now", and `lazyOnload` can land after that on an
 * image-heavy page.
 *
 * `onLoad`, not `onReady`: it runs once, when this script has just defined
 * `window.Razorpay`. `onReady` also runs on every remount, by which time
 * something may have swapped in Razorpay's standard script.
 */
export function RazorpayScript() {
  if (!isRazorpayConfigured()) return null;
  return (
    <Script
      src={RAZORPAY_SCRIPT_URL}
      strategy="afterInteractive"
      onLoad={rememberMagicConstructor}
    />
  );
}
