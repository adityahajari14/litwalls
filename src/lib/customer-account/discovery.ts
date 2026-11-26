import "server-only";

import { customerAccountConfig } from "@/lib/shopify/env";

type OidcConfig = {
  authorization_endpoint: string;
  token_endpoint: string;
  end_session_endpoint: string;
  jwks_uri: string;
};

let cached: { config: OidcConfig; expiresAt: number } | null = null;

/** These endpoints don't change at runtime; refetching per-request would be wasteful. */
const DISCOVERY_TTL_MS = 60 * 60 * 1000;

/**
 * Where Shopify serves this shop's Customer Account endpoints.
 *
 * The shop id is a number (68498260142), not a hostname. It used to be put
 * straight into `https://{shopId}`, so every login request failed on a DNS
 * lookup and `/account/login` returned 500. Checked against the live store on
 * 2026-11-25:
 *
 * - OIDC discovery: https://shopify.com/authentication/{shopId}/.well-known/openid-configuration
 *   (the same document is mirrored at https://{store}.myshopify.com/.well-known/openid-configuration)
 * - GraphQL:        https://shopify.com/{shopId}/account/customer/api/{version}/graphql
 *   (as listed by https://{store}.myshopify.com/.well-known/customer-account-api)
 *
 * A shop id given with an explicit scheme is used as the base for both paths,
 * so a local mock of the Customer Account API can still run over plain HTTP.
 */
function customerAccountBase(): { auth: string; api: string } {
  const { shopId } = customerAccountConfig();
  if (/^https?:\/\//.test(shopId)) {
    const origin = shopId.replace(/\/$/, "");
    return { auth: origin, api: origin };
  }
  return {
    auth: `https://shopify.com/authentication/${shopId}`,
    api: `https://shopify.com/${shopId}/account`,
  };
}

export async function discoverOidcConfig(): Promise<OidcConfig> {
  if (cached && cached.expiresAt > Date.now()) {
    return cached.config;
  }

  const response = await fetch(`${customerAccountBase().auth}/.well-known/openid-configuration`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Failed to discover Customer Account OIDC config: ${response.status} ${response.statusText}`,
    );
  }

  const config = (await response.json()) as OidcConfig;
  cached = { config, expiresAt: Date.now() + DISCOVERY_TTL_MS };
  return config;
}

export function customerAccountGraphQLEndpoint(apiVersion: string) {
  return `${customerAccountBase().api}/customer/api/${apiVersion}/graphql`;
}
