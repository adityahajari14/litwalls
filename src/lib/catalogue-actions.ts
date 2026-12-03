"use server";

import { getCollectionListing } from "@/lib/collection-catalogue";
import { getProductListing } from "@/lib/product-listing";
import type { ProductPage } from "@/lib/shopify/products";

/**
 * Fetches the next page of a catalogue grid for the "Load more" button.
 *
 * A server action rather than a route handler so the Shopify token, the query
 * grammar and the sort mapping all stay on the server — the client sends a
 * cursor and the filters that are already visible in its own URL, nothing more.
 */
export async function loadMoreProducts({
  after,
  sort,
  format,
  collection,
  pageSize,
}: {
  after: string;
  sort?: string;
  format?: string;
  collection?: string;
  pageSize: number;
}): Promise<ProductPage> {
  const { products, hasNextPage, endCursor } = await getProductListing({
    after,
    sort,
    format,
    collection,
    pageSize,
  });

  return { products, hasNextPage, endCursor };
}

/** The same, for a collection's grid. */
export async function loadMoreCollectionProducts({
  handle,
  after,
  sort,
  subject,
  format,
  pageSize,
}: {
  handle: string;
  after: string;
  sort?: string;
  subject?: string;
  format?: string;
  pageSize: number;
}): Promise<ProductPage> {
  const result = await getCollectionListing(handle, { after, sort, subject, format, pageSize });

  if (!result) return { products: [], hasNextPage: false, endCursor: null };

  return {
    products: result.products,
    hasNextPage: result.hasNextPage,
    endCursor: result.endCursor,
  };
}
