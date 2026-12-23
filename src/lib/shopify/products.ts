import "server-only";

import { storefront } from "@/lib/shopify/client";
import {
  GET_COLLECTION_INDEX,
  GET_COLLECTION_PRODUCTS,
  GET_COLLECTIONS,
  GET_PRODUCT_BY_HANDLE,
  GET_PRODUCT_COLLECTIONS,
  GET_PRODUCT_HANDLES,
  GET_PRODUCT_INDEX,
  GET_PRODUCTS_BY_IDS,
  GET_PRODUCTS,
  GET_VARIANT_INVENTORY,
  GET_VARIANTS_INVENTORY,
  PREDICTIVE_SEARCH,
} from "@/lib/shopify/queries";
import {
  CUSTOM_TAG,
  SPLIT_TAG,
  SPLIT_POSTER_TAG,
  isCustomProduct,
  isSplitProduct,
} from "@/lib/product";
import {
  type Collection,
  type CollectionSummary,
  type Image,
  type Product,
} from "@/lib/shopify/types";

/**
 * Catalogue data changes rarely. Edits in Shopify reach a product's own page
 * at once through the catalogue webhook (api/fastrr/catalog-webhook), so this
 * window only bounds how stale a listing can get. Each page rebuild is a
 * billed Vercel ISR write (about 85 units for a product page), and a page is
 * rebuilt as often as its shortest fetch window, so keep every window that a
 * page reads at least this long.
 */
const CATALOGUE_REVALIDATE = 60 * 60;

export type ProductSortKey =
  | "BEST_SELLING"
  | "CREATED_AT"
  | "PRICE"
  | "TITLE"
  | "RELEVANCE";

/** One page of products, plus the cursor needed to ask for the next one. */
export type ProductPage = {
  products: Product[];
  hasNextPage: boolean;
  endCursor: string | null;
};

export type ProductQuery = {
  first?: number;
  query?: string;
  sortKey?: ProductSortKey;
  /** `CREATED_AT` and `PRICE` both ascend by default. */
  reverse?: boolean;
  /** Cursor from a previous page's `endCursor`. */
  after?: string | null;
};

/**
 * A page of products with its cursor.
 *
 * The catalogue pages used to take the first 48 and stop, which quietly made
 * every product past the 48th unreachable from /products as the catalogue
 * grew. Anything that needs to page through the catalogue uses this;
 * `getProducts` stays as the convenience wrapper for the fixed-size shelves.
 */
export async function getProductPage({
  first = 24,
  query,
  sortKey,
  reverse,
  after,
}: ProductQuery = {}): Promise<ProductPage> {
  const data = await storefront<{
    products: {
      nodes: Product[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  }>(GET_PRODUCTS, {
    variables: { first, query, sortKey, reverse, after: after ?? null },
    revalidate: CATALOGUE_REVALIDATE,
    tags: ["products"],
  });

  return {
    products: data.products.nodes,
    hasNextPage: data.products.pageInfo.hasNextPage,
    endCursor: data.products.pageInfo.endCursor,
  };
}

export async function getProducts(options: ProductQuery = {}): Promise<Product[]> {
  const { products } = await getProductPage(options);
  return products;
}

export type ProductIndexEntry = { id: string; tags: string[] };

type IndexConnection = {
  nodes: ProductIndexEntry[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

/**
 * Id and tags of every product, or of every product in one collection, in sort
 * order. What the catalogue filters on, without hundreds of full records.
 * Null when the collection doesn't exist.
 */
export async function getProductIndex(
  options:
    | { collection?: undefined; sortKey?: ProductSortKey; reverse?: boolean }
    | { collection: string; sortKey?: CollectionSortKey; reverse?: boolean },
): Promise<ProductIndexEntry[] | null> {
  const { collection, sortKey, reverse } = options;
  const entries: ProductIndexEntry[] = [];
  let after: string | null = null;

  do {
    const variables = { first: 250, sortKey, reverse, after };
    let page: IndexConnection;

    if (collection) {
      const data: { collection: { products: IndexConnection } | null } =
        await storefront(GET_COLLECTION_INDEX, {
          variables: { ...variables, handle: collection },
          revalidate: CATALOGUE_REVALIDATE,
          tags: ["products", `collection:${collection}`],
        });
      if (!data.collection) return null;
      page = data.collection.products;
    } else {
      const data: { products: IndexConnection } = await storefront(
        GET_PRODUCT_INDEX,
        { variables, revalidate: CATALOGUE_REVALIDATE, tags: ["products"] },
      );
      page = data.products;
    }

    entries.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);

  return entries;
}

/** Full records for these products, in the order given. */
export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return [];

  const data = await storefront<{ nodes: (Product | null)[] }>(
    GET_PRODUCTS_BY_IDS,
    { variables: { ids }, revalidate: CATALOGUE_REVALIDATE, tags: ["products"] },
  );

  return data.nodes.filter((node): node is Product => node !== null);
}

/**
 * How many products the catalogue actually holds.
 *
 * `/products` previously printed `products.length` after slicing to 48, so it
 * announced "48 prints" whether the store had 48 or 400 — which reads as a very
 * small shop to anyone comparing. Counting handles is the cheapest way to ask:
 * the query returns one string per product rather than the full record.
 *
 */
export async function getProductCount(): Promise<{
  count: number;
  atLeast: boolean;
}> {
  const handles = await getAllProductHandles();
  return { count: handles.length, atLeast: false };
}

/**
 * Turns a shopper's words into a query for Shopify's search syntax.
 *
 * The query goes into a filter language where `:`, quotes, parentheses and a
 * leading `-` are operators. Left raw, a search for `size:A3` or an unbalanced
 * quote is either silently reinterpreted as a field filter or rejected
 * outright — so everything but letters and digits is dropped, and the words
 * are lowercased so "AND" / "OR" / "NOT" can't act as operators either.
 *
 * The last word gets a `*`, making it a prefix match. This used to wrap the
 * whole term in quotes instead, which is an exact-phrase search: "ferr" found
 * nothing at all until the shopper had typed "ferrari" in full, and anyone
 * who stopped a letter short was told the store had no such poster.
 *
 * Returns null when nothing searchable is left.
 */
export function buildSearchQuery(term: string): string | null {
  const words = term
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length === 0) return null;

  return words
    .map((word, index) => (index === words.length - 1 ? `${word}*` : word))
    .join(" ");
}

/**
 * Matches for a half-typed term, for the header's live search.
 *
 * Shopify's predictive search rather than the filter grammar above: it is
 * typo-tolerant as well as prefix-aware. Throws on an API error so the caller
 * can fall back to `searchProducts`.
 */
export async function suggestProducts(term: string, limit = 6): Promise<Product[]> {
  const trimmed = term.trim();
  if (!trimmed) return [];

  const data = await storefront<{
    predictiveSearch: { products: Product[] } | null;
  }>(PREDICTIVE_SEARCH, {
    // Shopify caps predictive results at 10 per type.
    variables: { query: trimmed, limit: Math.min(limit, 10) },
    revalidate: CATALOGUE_REVALIDATE,
    tags: ["products"],
  });

  return data.predictiveSearch?.products ?? [];
}

/**
 * Free-text product search for the `/search` page. Returns nothing for a
 * blank term rather than the whole catalogue.
 *
 * Falls back to the predictive search when the main query finds nothing, so a
 * misspelling that the live popup forgave ("ferari") doesn't then land on a
 * results page claiming there are no matches.
 */
export async function searchProducts(term: string, first = 48): Promise<Product[]> {
  const query = buildSearchQuery(term);
  if (!query) return [];

  const products = await getProducts({ first, query, sortKey: "RELEVANCE" });
  if (products.length > 0) return products;

  try {
    return await suggestProducts(term, 10);
  } catch {
    return [];
  }
}

export async function getProduct(
  handle: string,
  { revalidate = CATALOGUE_REVALIDATE }: { revalidate?: number } = {},
): Promise<Product | null> {
  const data = await storefront<{ product: Product | null }>(
    GET_PRODUCT_BY_HANDLE,
    {
      variables: { handle },
      revalidate,
      tags: ["products", `product:${handle}`],
    },
  );

  return data.product;
}

type HandleNode = {
  handle: string;
  tags: string[];
  updatedAt: string;
  featuredImage: { url: string } | null;
};

async function getHandlePage(first: number, after: string | null) {
  const data = await storefront<{
    products: {
      nodes: HandleNode[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  }>(GET_PRODUCT_HANDLES, {
    variables: { first, after },
    revalidate: CATALOGUE_REVALIDATE,
    tags: ["products"],
  });

  return {
    ...data.products.pageInfo,
    nodes: data.products.nodes,
    handles: data.products.nodes
      .map((node) => node.handle),
  };
}

/**
 * The first products' handles, for pages built ahead of time. The rest are
 * rendered on their first visit, so this bounds the build, not the catalogue.
 */
export async function getProductHandles(first = 250): Promise<string[]> {
  return (await getHandlePage(first, null)).handles;
}

/** Every product handle, however large the catalogue grows. */
export async function getAllProductHandles(): Promise<string[]> {
  const handles: string[] = [];
  let after: string | null = null;

  do {
    const page = await getHandlePage(250, after);
    handles.push(...page.handles);
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);

  return handles;
}

/** Every product with its last edit and main image, for the sitemap. */
export async function getSitemapProducts(): Promise<
  { handle: string; updatedAt: string; image: string | null }[]
> {
  const products: { handle: string; updatedAt: string; image: string | null }[] = [];
  let after: string | null = null;

  do {
    const page = await getHandlePage(250, after);
    for (const node of page.nodes) {
      products.push({
        handle: node.handle,
        updatedAt: node.updatedAt,
        image: node.featuredImage?.url ?? null,
      });
    }
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);

  return products;
}

/** Defined in the client-safe module; re-exported so server callers keep one import. */
export { CUSTOM_TAG, SPLIT_TAG } from "@/lib/product";

/** How many matches to pull before re-checking a tag search case-sensitively. */
const TAG_SEARCH_LIMIT = 50;

/** Room for the custom products a standard shelf fetches and then drops. */
const CUSTOM_HEADROOM = 8;

/**
 * Products the customer supplies the artwork for.
 *
 * Returns whatever Shopify actually has tagged. Callers render nothing when
 * this is empty rather than showing a section promising products that do not
 * exist yet.
 */
export async function getCustomProducts(first = 8): Promise<Product[]> {
  // Over-fetched and re-checked: the tag search is case-insensitive and also
  // returns posters with a descriptive "Custom" tag. See isCustomProduct.
  const products = await getProducts({
    first: TAG_SEARCH_LIMIT,
    query: `tag:${CUSTOM_TAG}`,
  });
  return products.filter(isCustomProduct).slice(0, first);
}

/**
 * Ready-made split-in-3 sets — not the custom split poster, which only
 * appears under "Design your own". Empty until such products are published.
 */
export async function getSplitProducts(first = 8): Promise<Product[]> {
  // Both markers (see isSplitProduct). `tag:split` also pulls in the ordinary
  // posters with a plain "Split" tag, hence the roomier limit and the re-check.
  const products = await getProducts({
    first: 100,
    query: `tag:${SPLIT_TAG} OR tag:'${SPLIT_POSTER_TAG}'`,
  });
  return products
    .filter((product) => isSplitProduct(product) && !isCustomProduct(product))
    .slice(0, first);
}

/**
 * How many ready-made split sets each collection holds, by collection handle.
 * Collections with none are absent. Drives the "Split Posters" menu.
 */
export async function getSplitCountsByCollection(): Promise<
  Record<string, number>
> {
  const counts: Record<string, number> = {};
  let after: string | null = null;

  do {
    const data: {
      products: {
        nodes: { tags: string[]; collections: { nodes: { handle: string }[] } }[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    } = await storefront(GET_PRODUCT_COLLECTIONS, {
      // Case-insensitive on Shopify's side, so re-checked below.
      variables: {
        query: `tag:${SPLIT_TAG} OR tag:'${SPLIT_POSTER_TAG}'`,
        after,
      },
      revalidate: CATALOGUE_REVALIDATE,
      tags: ["products", "collections"],
    });

    for (const product of data.products.nodes) {
      if (!isSplitProduct(product) || isCustomProduct(product)) continue;
      for (const { handle } of product.collections.nodes) {
        counts[handle] = (counts[handle] ?? 0) + 1;
      }
    }

    after = data.products.pageInfo.hasNextPage
      ? data.products.pageInfo.endCursor
      : null;
  } while (after);

  return counts;
}

/**
 * The catalogue minus the custom-print products.
 *
 * A caller's `query` is passed through untouched; the exclusion happens on
 * the results.
 */
export async function getStandardProducts({
  first = 24,
  ...options
}: {
  first?: number;
  query?: string;
  sortKey?: ProductSortKey;
  reverse?: boolean;
} = {}): Promise<Product[]> {
  // Asks for a few more than needed and drops the custom products afterwards,
  // rather than excluding them with `-tag:custom` — that search is
  // case-insensitive and would also remove every poster with a descriptive
  // "Custom" tag. The headroom covers the handful of real custom products, so
  // a shelf of four still comes back with four.
  const products = await getProducts({
    ...options,
    first: Math.min(first + CUSTOM_HEADROOM, 250),
  });
  return products.filter((product) => !isCustomProduct(product)).slice(0, first);
}

/**
 * Collections that exist in Shopify but must never show up in browse
 * navigation. `custom-prints` is the customer-upload range: it has its own
 * entry point (`/custom`, "Design your own"). Full collection grids include it;
 * compact navigation keeps it separate.
 */
const HIDDEN_COLLECTION_HANDLES = new Set([
  "custom-prints",
  // The lists the bundle discounts point at (shopify/bundle-lists.ts).
  "bundle-single-posters",
  "bundle-split-sets",
  // Discount plumbing, not a range: it exists so the bundle codes can reach
  // the custom poster (see scripts/sync-discounts.mjs). It isn't published to
  // any sales channel, so this is only a second lock on the same door.
  "bundle-custom-posters",
]);

/**
 * Collections worth linking to.
 *
 * Two things are settled here so no caller has to think about them:
 *
 *   - **Empty collections are dropped.** Shopify returns a collection whether
 *     or not anything in it is published, so a range whose products were all
 *     archived kept its place in the header, the footer and the home page and
 *     led to "Nothing in this collection yet".
 *   - **A cover is filled in.** When no collection image is set in admin the
 *     first product's artwork stands in, so every tile on the site shows a
 *     poster rather than a placeholder.
 */
type CollectionNode = Collection & {
  previews: { nodes: { featuredImage: Image | null }[] };
  counted: { nodes: { id: string }[] };
};

async function getCollectionPage(first: number, after: string | null = null) {
  const data = await storefront<{
    collections: {
      nodes: CollectionNode[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  }>(
    GET_COLLECTIONS,
    { variables: { first, after }, revalidate: CATALOGUE_REVALIDATE, tags: ["collections"] },
  );
  return data.collections;
}

function summarizeCollections(nodes: CollectionNode[], includeCustom = false): CollectionSummary[] {
  return nodes
    .filter((collection) =>
      !HIDDEN_COLLECTION_HANDLES.has(collection.handle) ||
      (includeCustom && collection.handle === "custom-prints"),
    )
    .map(({ previews, counted, ...collection }) => {
      const images = previews.nodes
        .map((product) => product.featuredImage)
        .filter((image): image is Image => image !== null);

      return {
        ...collection,
        image: collection.image ?? images[0] ?? null,
        previews: images,
        productCount: counted.nodes.length,
      };
    })
    .filter((collection) => collection.productCount > 0);
}

export async function getCollections(first = 12): Promise<CollectionSummary[]> {
  return summarizeCollections((await getCollectionPage(first)).nodes);
}

/** Every published, nonempty range, including custom prints, without a tile cap. */
export async function getAllCollections(): Promise<CollectionSummary[]> {
  const nodes: CollectionNode[] = [];
  let after: string | null = null;

  do {
    const page = await getCollectionPage(50, after);
    nodes.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);

  return summarizeCollections(nodes, true);
}

/**
 * Sort keys Shopify accepts *within a collection*. Deliberately a different
 * union from ProductSortKey: a collection has a curated manual order
 * (`COLLECTION_DEFAULT`) that the global product list has no equivalent for,
 * and it does not accept `RELEVANCE`.
 */
export type CollectionSortKey =
  | "COLLECTION_DEFAULT"
  | "BEST_SELLING"
  | "CREATED"
  | "PRICE"
  | "TITLE";

export async function getCollectionProducts(
  handle: string,
  {
    first = 24,
    sortKey,
    reverse,
    after,
  }: {
    first?: number;
    sortKey?: CollectionSortKey;
    reverse?: boolean;
    after?: string | null;
  } = {},
): Promise<
  | ({ collection: Collection; products: Product[] } & {
      hasNextPage: boolean;
      endCursor: string | null;
    })
  | null
> {
  const data = await storefront<{
    collection:
      | (Collection & {
          products: {
            nodes: Product[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
        })
      | null;
  }>(GET_COLLECTION_PRODUCTS, {
    variables: { handle, first, sortKey, reverse, after: after ?? null },
    revalidate: CATALOGUE_REVALIDATE,
    tags: ["products", `collection:${handle}`],
  });

  if (!data.collection) return null;

  const { products, ...collection } = data.collection;
  return {
    collection,
    products: products.nodes,
    hasNextPage: products.pageInfo.hasNextPage,
    endCursor: products.pageInfo.endCursor,
  };
}

/** Full collection inventory for subject facets and filtering before pagination. */
export async function getAllCollectionProducts(handle: string, options: {
  sortKey?: CollectionSortKey;
  reverse?: boolean;
} = {}): Promise<{ collection: Collection; products: Product[] } | null> {
  const products: Product[] = [];
  let collection: Collection | null = null;
  let after: string | null = null;
  do {
    const page = await getCollectionProducts(handle, { ...options, first: 250, after });
    if (!page) return null;
    collection = page.collection;
    products.push(...page.products);
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);
  return collection ? { collection, products } : null;
}

/**
 * Stock for every variant of a product, in one request.
 *
 * Used by the product page, where each size has its own stock level. Asking
 * per variant would multiply every page's requests by the number of sizes,
 * which during a full build is enough to get connections reset by Shopify.
 *
 * If the Storefront token lacks `unauthenticated_read_product_inventory`,
 * the values are null and the quantity selector has no known stock limit.
 */
export async function getVariantQuantities(
  variantIds: string[],
  handle?: string,
): Promise<Record<string, number | null>> {
  const result: Record<string, number | null> = {};
  for (const id of variantIds) result[id] = null;

  if (variantIds.length === 0) return result;

  try {
    const data = await storefront<{
      nodes: ({ id: string; quantityAvailable: number | null } | null)[];
    }>(GET_VARIANTS_INVENTORY, {
      variables: { ids: variantIds },
      // Not a minute: this fetch sets how often the whole product page is
      // rebuilt. Stock isn't tracked yet, and when it is, the product webhook
      // refreshes this through the product's tag.
      revalidate: CATALOGUE_REVALIDATE,
      tags: handle ? ["inventory", `product:${handle}`] : ["inventory"],
    });

    for (const node of data.nodes) {
      if (node?.id) result[node.id] = node.quantityAvailable ?? null;
    }
  } catch {
    // Leave every entry null — unknown stock, not zero stock.
  }

  return result;
}

export async function getVariantQuantityAvailable(
  variantId: string,
): Promise<number | null> {
  try {
    const data = await storefront<{
      node: { quantityAvailable: number } | null;
    }>(GET_VARIANT_INVENTORY, {
      variables: { id: variantId },
      revalidate: CATALOGUE_REVALIDATE,
      tags: ["inventory"],
    });

    return data.node?.quantityAvailable ?? null;
  } catch {
    return null;
  }
}
