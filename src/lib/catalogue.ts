import type { CollectionSortKey, ProductSortKey } from "@/lib/shopify/products";

/**
 * The sort options a shopper actually gets, and how each maps onto Shopify.
 *
 * Kept out of the page components because two surfaces render them — the full
 * catalogue and a collection page — against two different Shopify sort-key
 * unions, and the labels must not drift apart between the two.
 *
 * "Featured" leads and is the default. `/products` previously passed no sort
 * key at all, so the main browsing page showed Shopify's arbitrary default
 * ordering and the store's proven sellers landed wherever they happened to
 * fall.
 */
export type SortOption = {
  /** What appears in the URL — short, readable, stable. */
  value: string;
  label: string;
  product: { sortKey: ProductSortKey; reverse?: boolean };
  /** A collection has a curated manual order the global list has no analogue for. */
  collection: { sortKey: CollectionSortKey; reverse?: boolean };
};

export const SORT_OPTIONS: SortOption[] = [
  {
    value: "featured",
    label: "Featured",
    product: { sortKey: "BEST_SELLING" },
    collection: { sortKey: "COLLECTION_DEFAULT" },
  },
  {
    value: "new",
    label: "Newest",
    product: { sortKey: "CREATED_AT", reverse: true },
    collection: { sortKey: "CREATED", reverse: true },
  },
  {
    value: "price-asc",
    label: "Price: low to high",
    product: { sortKey: "PRICE" },
    collection: { sortKey: "PRICE" },
  },
  {
    value: "price-desc",
    label: "Price: high to low",
    product: { sortKey: "PRICE", reverse: true },
    collection: { sortKey: "PRICE", reverse: true },
  },
  {
    value: "title",
    label: "A–Z",
    product: { sortKey: "TITLE" },
    collection: { sortKey: "TITLE" },
  },
];

export const DEFAULT_SORT = SORT_OPTIONS[0];

export function sortOption(value: string | undefined): SortOption {
  return SORT_OPTIONS.find((option) => option.value === value) ?? DEFAULT_SORT;
}
