/**
 * Which bundle a product counts toward, decided from the product alone.
 *
 * Plain JavaScript on purpose: the storefront (offers.ts), the list sync
 * (shopify/bundle-lists.ts) and the one-off setup script
 * (scripts/sync-discounts.mjs, run by node with no build) all import this one
 * rule, so what the cart promises and what Shopify discounts cannot drift.
 *
 * Tags are compared exactly, case and all. See isCustomProduct in product.ts.
 */

/** Printed from the customer's own file. */
export const CUSTOM_TAG = "custom";
/** The custom split poster's marker. */
export const SPLIT_TAG = "split";
/** The marker on ready-made split-in-3 sets. */
export const SPLIT_POSTER_TAG = "Split Poster";
/** Anything sold that is not a poster (tape and the like). Earns no bundle. */
export const ACCESSORY_TAG = "accessory";

/** The custom products that are single posters. */
export const CUSTOM_SINGLE_POSTER_HANDLES = ["custom-poster"];

/**
 * Every poster is a single unless something says otherwise, so a new one
 * joins the bundles without anyone listing it anywhere.
 *
 * @param {{ handle: string, tags?: string[] }} product
 * @returns {"single" | "split" | null}
 */
export function bundleLadderFor({ handle, tags = [] }) {
  if (tags.includes(ACCESSORY_TAG)) return null;
  if (tags.includes(SPLIT_TAG) || tags.includes(SPLIT_POSTER_TAG)) return "split";
  // The other custom products are packs of small prints, not posters.
  if (tags.includes(CUSTOM_TAG)) {
    return CUSTOM_SINGLE_POSTER_HANDLES.includes(handle) ? "single" : null;
  }
  return "single";
}
