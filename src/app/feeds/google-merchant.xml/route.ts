import { buildMerchantFeed } from "@/lib/merchant-feed";

/**
 * Google Merchant Center fetches this on a schedule. Rebuilt at most hourly;
 * the catalogue data underneath has its own cache.
 */
export const revalidate = 3600;

export async function GET() {
  return new Response(await buildMerchantFeed(), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
