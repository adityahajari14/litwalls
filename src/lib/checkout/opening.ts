"use client";

/** Whether the "Opening secure checkout" screen is up. Set by startCheckout. */
let opening = false;
const listeners = new Set<() => void>();

export function setCheckoutOpening(next: boolean): void {
  if (opening === next) return;
  opening = next;
  listeners.forEach((listener) => listener());
}

export const isCheckoutOpening = () => opening;

export function onCheckoutOpeningChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
