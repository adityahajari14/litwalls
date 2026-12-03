/**
 * Presentation helpers for a Shopify product that are not part of the raw API
 * shape (those live in `shopify/types.ts`). Plain functions, safe on the client.
 */

import {
  CUSTOM_TAG,
  SPLIT_POSTER_TAG,
  SPLIT_TAG,
} from "@/lib/bundle-ladder.mjs";
import type { Product } from "@/lib/shopify/types";

/**
 * The marker tags, kept with the bundle rule that reads them:
 *
 *   - CUSTOM_TAG marks customer-uploaded artwork. Custom products are ordinary
 *     Shopify products, and the tag is the only thing separating them from the
 *     rest of the catalogue, so it has to match Shopify admin exactly.
 *   - SPLIT_TAG and SPLIT_POSTER_TAG mark split-in-3 posters, which have their
 *     own bundle ladder counted in sets. SPLIT_POSTER_TAG is what the
 *     catalogue's ready-made sets carry, alongside a descriptive "Split". A
 *     plain "Split" tag on its own is NOT a marker.
 */
export { CUSTOM_TAG, SPLIT_POSTER_TAG, SPLIT_TAG };

/**
 * Whether a product carries one of the marker tags above — compared exactly,
 * case and all, and that is deliberate.
 *
 * Shopify's own tag search (`tag:custom`) is case-insensitive, and the
 * catalogue's descriptive tags include "Custom" and "Split" on ordinary
 * posters (a custom livery, a split composition). Trusting the search alone
 * pulled those posters out of the main catalogue, listed them under "Design
 * your own", and counted them on the split-set bundle ladder. The lowercase
 * marker is the only thing that means what these helpers mean, so every
 * Shopify tag query is re-checked with them.
 */
export function isCustomProduct(product: { tags?: string[] }): boolean {
  return product.tags?.includes(CUSTOM_TAG) ?? false;
}

export function isSplitProduct(product: { tags?: string[] }): boolean {
  return (
    (product.tags?.includes(SPLIT_TAG) ||
      product.tags?.includes(SPLIT_POSTER_TAG)) ??
    false
  );
}

/** Section tags the catalogue is organised by, richest label first. */
const SECTION_TAGS = ["Marvel", "DC", "Music", "Movies", "Series"] as const;

/**
 * A human category to show as the PDP eyebrow and a breadcrumb segment.
 *
 * Every product is titled `Name … | X Posters`, so the suffix after the last
 * pipe is the most specific label available — `productType` is empty on the
 * live catalogue. Falls back to a known section tag, then `productType`, then
 * nothing (the eyebrow simply doesn't render).
 */
export function productCategory(product: Product): string | null {
  const pipe = product.title.lastIndexOf("|");
  if (pipe !== -1) {
    const suffix = product.title.slice(pipe + 1).trim();
    if (suffix) return suffix;
  }

  const section = SECTION_TAGS.find((tag) => product.tags.includes(tag));
  if (section) return `${section} Posters`;

  return product.productType || null;
}

/**
 * The title with its trailing ` | X Posters` suffix removed, for use as the
 * on-page `h1`. The full `product.title` is still what feeds `<title>`,
 * OpenGraph and the Product schema — this is a display-only trim.
 */
export function displayTitle(product: Product): string {
  const pipe = product.title.lastIndexOf("|");
  if (pipe === -1) return product.title;
  const head = product.title.slice(0, pipe).trim();
  return head || product.title;
}
