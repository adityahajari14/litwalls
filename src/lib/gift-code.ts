import "server-only";

import { BUNDLE_DISCOUNT_CODES, GIFT_DISCOUNT_ALIAS } from "@/lib/offers";
import type { Cart } from "@/lib/shopify/types";

/**
 * The free gift's Shopify discount code: a fixed amount off the two gift
 * variants, once per order, that combines with the bundles.
 *
 * Shopify applies only one buy-X-get-Y per order, so a gift made that way
 * could never be had together with a bundle. Instead the cart adds the real
 * pack, marked GIFT_ATTRIBUTE, and puts this code on the cart. The site applies
 * it only while the order qualifies and takes it off the moment it doesn't
 * (enforceGift in shopify/cart.ts). scripts/sync-discounts.mjs creates it.
 *
 * Server-only, and never sent to the browser (see cartForBrowser). Neither
 * Shopify nor Razorpay can hold this code to the ₹798-after-bundles rule —
 * their minimums count only the gift products — so a customer who learned it
 * could type it on any order with a 5-pack in it. Keeping it out of the page,
 * and the cart the page reads is what keeps it unknown there. Razorpay's
 * checkout still shows it: Razorpay names the coupon after the code (the
 * Shopify title it had when Razorpay first synced) and kept that name when the
 * title was renamed to "FREE PHOTO PRINTS".
 */
export const GIFT_CODE = "LWG-L35BDKFSE6D5";

/**
 * Every code the cart applies on the customer's behalf.
 *
 * The auto-apply logic adds and removes exactly these, and leaves anything
 * else on the cart alone.
 */
export const MANAGED_DISCOUNT_CODES: string[] = [...BUNDLE_DISCOUNT_CODES, GIFT_CODE];

/** The cart as the browser may see it: the gift's code replaced by an alias. */
export function cartForBrowser(cart: Cart): Cart {
  const mask = (code: string) => (code === GIFT_CODE ? GIFT_DISCOUNT_ALIAS : code);

  return {
    ...cart,
    discountCodes: cart.discountCodes.map((discount) => ({
      ...discount,
      code: mask(discount.code),
    })),
    discountAllocations: cart.discountAllocations.map((allocation) =>
      allocation.code ? { ...allocation, code: mask(allocation.code) } : allocation,
    ),
    lines: {
      ...cart.lines,
      nodes: cart.lines.nodes.map((line) => ({
        ...line,
        discountAllocations: line.discountAllocations.map((allocation) =>
          allocation.code ? { ...allocation, code: mask(allocation.code) } : allocation,
        ),
      })),
    },
  };
}
