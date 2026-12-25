import { customProductConfig } from "@/lib/custom-products";
import { isCustomProduct, isSplitProduct } from "@/lib/product";

/**
 * The border choice on a single poster: a thin white one (the standard, and
 * what every poster gets unless told otherwise) or none.
 *
 * It travels as a line attribute rather than a Shopify variant, so prices,
 * stock and bundles don't change. Only "No border" is ever written. A poster
 * added from a card, where nobody is asked, then sits on the same cart line as
 * one added from its own page.
 *
 * Studio reads this attribute to cut the poster (its `lib/orders/extract.ts`),
 * and its `check:drift` compares these two values.
 */
export const BORDER_ATTRIBUTE = "Border";
export const NO_BORDER = "No border";
export const WHITE_BORDER = "White border";

type Attributes = { key: string; value: string | null }[];

/**
 * Catalogue posters and the Custom Poster. A split poster never has a border
 * (it would break up the picture) and photo prints have their own.
 */
export function hasBorderChoice(product: { handle: string; tags?: string[] }): boolean {
  const config = customProductConfig(product.handle);
  if (config) return config.kind === "poster";
  return !isCustomProduct(product) && !isSplitProduct(product);
}

export function isBorderless(attributes: Attributes): boolean {
  return attributes.some(({ key, value }) => key === BORDER_ATTRIBUTE && value === NO_BORDER);
}

/** The same attributes with the border choice set. */
export function withBorder<T extends Attributes[number]>(
  attributes: T[],
  noBorder: boolean,
): (T | { key: string; value: string })[] {
  const rest = attributes.filter(({ key }) => key !== BORDER_ATTRIBUTE);
  return noBorder ? [...rest, { key: BORDER_ATTRIBUTE, value: NO_BORDER }] : rest;
}
