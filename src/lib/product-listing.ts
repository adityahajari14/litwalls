import "server-only";

import { sortOption } from "@/lib/catalogue";
import {
  collectionProductPage,
  type CollectionFacet,
} from "@/lib/collection-filters";
import { isCustomProduct, isSplitProduct } from "@/lib/product";
import {
  getCollections,
  getProductIndex,
  getProductsByIds,
} from "@/lib/shopify/products";

/**
 * One page of /products, narrowed by print type (single or split) and by
 * collection.
 *
 * Filtering happens here rather than in a Shopify query: the split markers are
 * case-sensitive tags and Shopify's tag search is not (see isSplitProduct).
 * Custom prints are left out, as they need an upload before they can be bought.
 */
export async function getProductListing({
  sort,
  format,
  collection,
  after,
  pageSize,
}: {
  sort?: string;
  format?: string;
  collection?: string;
  after?: string;
  pageSize: number;
}) {
  const option = sortOption(sort);
  const [allCollections, wholeIndex] = await Promise.all([
    getCollections(50),
    // Needed unless a collection is picked, which the list above must confirm.
    collection ? null : getProductIndex(option.product),
  ]);
  const collections = allCollections.map(({ handle, title }) => ({
    handle,
    title,
  }));

  // An unknown value (an old bookmark) is ignored rather than matching nothing.
  const activeCollection = collections.find(
    (entry) => entry.handle === collection,
  )?.handle;
  const activeFormat =
    format === "single" || format === "split" ? format : undefined;

  const index =
    wholeIndex ??
    (await getProductIndex(
      activeCollection
        ? { collection: activeCollection, ...option.collection }
        : option.product,
    ));
  const standard = (index ?? []).filter((entry) => !isCustomProduct(entry));
  const split = standard.filter(isSplitProduct).length;

  const matching = activeFormat
    ? standard.filter(
        (entry) => isSplitProduct(entry) === (activeFormat === "split"),
      )
    : standard;
  const page = collectionProductPage(matching, after, pageSize);

  const formats: CollectionFacet[] = [
    { value: "single", label: "Single posters", count: standard.length - split },
    { value: "split", label: "Split posters", count: split },
  ];

  return {
    products: await getProductsByIds(page.products.map((entry) => entry.id)),
    hasNextPage: page.hasNextPage,
    endCursor: page.endCursor,
    total: matching.length,
    formats,
    formatTotal: standard.length,
    collections,
    format: activeFormat,
    collection: activeCollection,
  };
}
