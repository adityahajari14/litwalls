"use client";

import { cartKey } from "@/lib/checkout/cart-key";
import { isRazorpayConfigured } from "@/lib/checkout/razorpay-config";
import type { RegisteredCart } from "@/lib/checkout/razorpay-order";
import type { Cart } from "@/lib/shopify/types";

/** Prices and stock can move, so a cart left open longer is registered again. */
const FRESH_MS = 5 * 60 * 1000;

let prepared: { key: string; at: number; cart: Promise<RegisteredCart | null> } | null = null;

/** Cart changes still on their way to Shopify. */
let changes = 0;

const matches = (key: string) =>
  prepared !== null && prepared.key === key && Date.now() - prepared.at < FRESH_MS;

/**
 * Runs a cart change (every one goes through cart-changes.ts). What was
 * prepared is for the cart as it was: tapping "+" and then Checkout must never
 * pay for the cart without the extra poster.
 */
export async function whileCartChanges<T>(change: () => Promise<T>): Promise<T> {
  changes += 1;
  prepared = null;
  try {
    return await change();
  } finally {
    changes -= 1;
  }
}

/**
 * Registers this cart with Razorpay ahead of the tap. It makes no order, so a
 * shopper who never taps Checkout leaves nothing behind in Razorpay. Silent: a
 * failure costs nothing.
 */
export function prepareCheckout(cart: Cart): void {
  const key = cartKey(cart);
  if (!isRazorpayConfigured() || changes > 0 || matches(key)) return;

  const registered = fetch("/api/checkout/prepare", { method: "POST" })
    .then((response) => response.json())
    // Only if the server saw the very cart that is on screen.
    .then(({ ok, cartKey: seen, checkoutId, prefill }) =>
      ok && seen === key ? { checkoutId, prefill } : null,
    )
    .catch(() => null);

  prepared = { key, at: Date.now(), cart: registered };
}

/**
 * The registration of exactly this cart, waiting for it if it is on its way.
 * Each is handed out once. Null means every step has to be done now.
 */
export async function takePreparedCart(cart: Cart): Promise<RegisteredCart | null> {
  const registered = matches(cartKey(cart)) ? prepared!.cart : null;
  prepared = null;
  return registered;
}
