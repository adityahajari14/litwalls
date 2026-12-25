import "server-only";

import { storefrontConfig } from "@/lib/shopify/env";

export class ShopifyError extends Error {
  constructor(
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "ShopifyError";
  }
}

type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

type RequestOptions = {
  variables?: Record<string, unknown>;
  /**
   * Seconds to cache. Omit for uncached (carts, anything user-specific).
   * `fetch` is uncached by default in this Next.js version, so caching is
   * always opt-in here.
   */
  revalidate?: number;
  tags?: string[];
  /**
   * Extra request headers. Only cart calls pass any (the shopper's Shopify
   * visitor ids, see cart.ts); cached catalogue reads must not, or each
   * visitor would get a cache entry of their own.
   */
  headers?: Record<string, string>;
};

/** Catalogue prose written in Shopify, as opposed to ids, titles or user input. */
const PROSE_KEYS = new Set(["altText", "description", "descriptionHtml"]);

/**
 * Swaps long dashes in catalogue prose for commas as it is read. The store's
 * copy style has none, and fixing it here covers hundreds of product entries
 * without rewriting them in Shopify.
 */
function withoutLongDashes(key: string, value: unknown) {
  return PROSE_KEYS.has(key) && typeof value === "string"
    ? value.replace(/\s*(?:—|&mdash;)\s*/g, ", ")
    : value;
}

export async function storefront<T>(
  query: string,
  { variables, revalidate, tags, headers }: RequestOptions = {},
): Promise<T> {
  const { endpoint, accessToken } = storefrontConfig();

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Storefront-Access-Token": accessToken,
      ...headers,
    },
    body: JSON.stringify({ query, variables }),
    ...(revalidate === undefined
      ? { cache: "no-store" as const }
      : { next: { revalidate, tags } }),
  });

  if (!response.ok) {
    throw new ShopifyError(
      `Storefront API returned ${response.status} ${response.statusText}`,
    );
  }

  // A GraphQL error still comes back as HTTP 200, so the body is the source
  // of truth for whether the request actually succeeded.
  const body = JSON.parse(
    await response.text(),
    withoutLongDashes,
  ) as GraphQLResponse<T>;

  if (body.errors?.length) {
    throw new ShopifyError(
      body.errors.map((error) => error.message).join("; "),
      body.errors,
    );
  }

  if (!body.data) {
    throw new ShopifyError("Storefront API returned no data");
  }

  return body.data;
}
