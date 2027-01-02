"use client";

import { useEffect, useSyncExternalStore } from "react";

import { LockIcon } from "@/components/icons";
import {
  isCheckoutOpening,
  onCheckoutOpeningChange,
} from "@/lib/checkout/opening";

/**
 * Covers the page from the tap on Checkout or Buy now until the checkout is
 * there, so the wait reads as progress and not as a button that did nothing.
 * Razorpay's own window opens above it.
 */
export function CheckoutOpening() {
  const opening = useSyncExternalStore(
    onCheckoutOpeningChange,
    isCheckoutOpening,
    () => false,
  );

  // Back from Shopify's checkout, the browser can restore this page exactly as
  // it was left: still opening. Start it afresh.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && isCheckoutOpening()) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  if (!opening) return null;

  return (
    <div
      role="status"
      className="page-enter fixed inset-0 z-80 grid place-content-center justify-items-center bg-paper px-6 text-center"
    >
      <span className="relative grid size-16 place-items-center text-brand-500">
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-spin rounded-full border-2 border-ink-100 border-t-brand-500"
        />
        <LockIcon className="size-6" aria-hidden="true" />
      </span>
      <p className="mt-6 font-display text-3xl text-ink-950">Opening secure checkout</p>
      <p className="mt-2 text-sm text-ink-600">This takes a few seconds.</p>
    </div>
  );
}
