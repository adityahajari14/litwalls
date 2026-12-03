import "server-only";

import { bundleLadderFor } from "@/lib/bundle-ladder.mjs";
import { admin } from "@/lib/shopify/admin";

/**
 * The two hidden collections the bundle discounts point at.
 *
 * A Shopify buy-X-get-Y cannot target "all products": it needs collections or
 * products named in advance. Naming the store's browsing collections meant a
 * new collection earned no bundle until someone re-ran a script. Instead the
 * discounts point at these two, and this module keeps them filled from each
 * product's own tags: on every product change (the catalogue webhook) and once
 * a day in full (/api/catalog/sync) in case a webhook went missing.
 *
 * They are manual collections, published to no sales channel. Which list a
 * product belongs on is bundleLadderFor, the same rule the cart counts by.
 * scripts/sync-discounts.mjs creates them and points the discounts at them.
 */

const LISTS = {
  single: "bundle-single-posters",
  split: "bundle-split-sets",
} as const;

type Ladder = keyof typeof LISTS;
const LADDERS = Object.keys(LISTS) as Ladder[];

/** Shopify's ceiling on one page, and on one add or remove. */
const BATCH = 250;

type ProductNode = {
  id: string;
  handle: string;
  tags: string[];
  status: string;
};

type Page<T> = {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

/** The list a product belongs on, or null for neither. */
function listFor(product: ProductNode): Ladder | null {
  return product.status === "ACTIVE" ? bundleLadderFor(product) : null;
}

/** Null until the setup script has created the lists. */
async function listIds(): Promise<Record<Ladder, string> | null> {
  const data = await admin<Record<Ladder, { nodes: { id: string; handle: string }[] }>>(
    `query($single: String!, $split: String!) {
      single: collections(first: 5, query: $single) { nodes { id handle } }
      split: collections(first: 5, query: $split) { nodes { id handle } }
    }`,
    { single: `handle:${LISTS.single}`, split: `handle:${LISTS.split}` },
  );

  const find = (ladder: Ladder) =>
    data[ladder].nodes.find((node) => node.handle === LISTS[ladder])?.id;
  const single = find("single");
  const split = find("split");

  return single && split ? { single, split } : null;
}

async function change(
  mutation: "collectionAddProducts" | "collectionRemoveProducts",
  collectionId: string,
  productIds: string[],
): Promise<void> {
  for (let start = 0; start < productIds.length; start += BATCH) {
    // Removal runs as a background job and has no synchronous form.
    const data = await admin<Record<string, { userErrors: { message: string }[] }>>(
      `mutation($id: ID!, $productIds: [ID!]!) {
        ${mutation}(id: $id, productIds: $productIds) {
          userErrors { message }
        }
      }`,
      { id: collectionId, productIds: productIds.slice(start, start + BATCH) },
    );

    const errors = data[mutation].userErrors;
    if (errors.length) {
      throw new Error(errors.map((error) => error.message).join("; "));
    }
  }
}

/**
 * Puts one product on the right list. Safe to repeat: it changes nothing when
 * the product is already where it belongs, so a webhook that its own change
 * provokes stops there.
 */
export async function syncProductBundleList(productId: number): Promise<void> {
  const lists = await listIds();
  if (!lists) return;

  // Re-read rather than trusted from the webhook, which may arrive out of order.
  const { product } = await admin<{
    product:
      | (ProductNode & { inSingle: boolean; inSplit: boolean })
      | null;
  }>(
    `query($id: ID!, $single: ID!, $split: ID!) {
      product(id: $id) {
        id handle tags status
        inSingle: inCollection(id: $single)
        inSplit: inCollection(id: $split)
      }
    }`,
    { id: `gid://shopify/Product/${productId}`, ...lists },
  );
  if (!product) return;

  const wanted = listFor(product);
  const held = { single: product.inSingle, split: product.inSplit };

  for (const ladder of LADDERS) {
    if (held[ladder] === (wanted === ladder)) continue;
    await change(
      wanted === ladder ? "collectionAddProducts" : "collectionRemoveProducts",
      lists[ladder],
      [product.id],
    );
  }
}

/** Every node of a paginated Admin connection. */
async function all<T>(
  page: (after: string | null) => Promise<Page<T>>,
): Promise<T[]> {
  const nodes: T[] = [];
  let after: string | null = null;

  do {
    const next: Page<T> = await page(after);
    nodes.push(...next.nodes);
    after = next.pageInfo.hasNextPage ? next.pageInfo.endCursor : null;
  } while (after);

  return nodes;
}

export type ListSyncSummary = Record<Ladder, { added: number; removed: number }>;

/** Compares both lists with the whole catalogue and puts right the difference. */
export async function syncAllBundleLists(): Promise<ListSyncSummary | null> {
  const lists = await listIds();
  if (!lists) return null;

  const products = await all<ProductNode>(async (after) => {
    const data = await admin<{ products: Page<ProductNode> }>(
      `query($after: String) {
        products(first: ${BATCH}, after: $after) {
          nodes { id handle tags status }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { after },
    );
    return data.products;
  });

  const summary: ListSyncSummary = {
    single: { added: 0, removed: 0 },
    split: { added: 0, removed: 0 },
  };

  for (const ladder of LADDERS) {
    const members = await all<{ id: string }>(async (after) => {
      const data = await admin<{ collection: { products: Page<{ id: string }> } }>(
        `query($id: ID!, $after: String) {
          collection(id: $id) {
            products(first: ${BATCH}, after: $after) {
              nodes { id }
              pageInfo { hasNextPage endCursor }
            }
          }
        }`,
        { id: lists[ladder], after },
      );
      return data.collection.products;
    });

    const held = new Set(members.map((member) => member.id));
    const wanted = new Set(
      products.filter((product) => listFor(product) === ladder).map((product) => product.id),
    );

    const add = [...wanted].filter((id) => !held.has(id));
    const remove = [...held].filter((id) => !wanted.has(id));

    await change("collectionAddProducts", lists[ladder], add);
    await change("collectionRemoveProducts", lists[ladder], remove);

    summary[ladder] = { added: add.length, removed: remove.length };
  }

  return summary;
}
