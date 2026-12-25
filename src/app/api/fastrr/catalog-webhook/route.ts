import { createHmac, timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";

import { syncProductBundleList } from "@/lib/shopify/bundle-lists";

/**
 * What happens when a product or collection changes in Shopify: the site's
 * cached pages for it are marked stale (refreshSite below), and a product is
 * put on the right bundle list (shopify/bundle-lists.ts).
 *
 * The address still says "fastrr", the checkout this site used before, because
 * Shopify's webhooks are set to it. Don't move it without changing them:
 * Settings → Notifications → Webhooks, for these events, JSON format:
 *
 *   Product creation · Product update · Product deletion
 *   Collection creation · Collection update · Collection deletion
 *
 * and copy the signing secret shown on that page into SHOPIFY_WEBHOOK_SECRET.
 *
 * The signature is enforced: without it anyone could make the site rebuild its
 * pages, or move products between bundles.
 */

function verified(body: string, signature: string | null, secret: string) {
  if (!signature) return false;

  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(signature, "base64");

  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Marks what this change affects as stale, so the next visit rebuilds it with
 * the new data instead of waiting out the catalogue's hour
 * (shopify/products.ts). Kept narrow on purpose: every rebuilt page is a
 * billed ISR write, and Shopify sends Product update for small things, so an
 * edit refreshes that product's own page and share card, not the whole site.
 * Listings that show it catch up within the hour.
 *
 * A new, deleted or re-collected product changes what the listings contain,
 * so those refresh everything tagged with the catalogue. That's rare.
 */
function refreshSite(topic: string, payload: { handle?: string }) {
  const handle = typeof payload.handle === "string" ? payload.handle : null;
  switch (topic) {
    case "products/update":
      if (handle) revalidateTag(`product:${handle}`, "max");
      else revalidateTag("products", "max");
      return;
    case "products/create":
    case "products/delete":
      revalidateTag("products", "max");
      revalidateTag("collections", "max");
      return;
    case "collections/create":
    case "collections/update":
    case "collections/delete":
      revalidateTag("collections", "max");
      if (handle) revalidateTag(`collection:${handle}`, "max");
      return;
  }
}

export async function POST(request: Request) {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;

  if (!secret) {
    return Response.json({ ok: false, error: "Not configured" }, { status: 503 });
  }

  // The raw bytes, exactly as sent: the signature covers those, and a
  // parse-and-reserialise round trip would not reproduce them.
  const body = await request.text();

  if (!verified(body, request.headers.get("x-shopify-hmac-sha256"), secret)) {
    return Response.json({ ok: false, error: "Bad signature" }, { status: 401 });
  }

  const topic = request.headers.get("x-shopify-topic") ?? "";

  try {
    const payload: unknown = JSON.parse(body);

    // Before anything that can fail, so an error below never leaves the site
    // showing the old product until the hour is up.
    refreshSite(topic, (payload ?? {}) as { handle?: string });

    // The bundle discounts depend on this. A failure is reported to Shopify
    // below, which retries. Any other topic is acknowledged and ignored, so a
    // webhook pointed here by mistake does not sit in Shopify's retry queue.
    if (topic === "products/create" || topic === "products/update") {
      await syncProductBundleList((payload as { id: number }).id);
    }

    return Response.json({ ok: true });
  } catch (error) {
    // Non-2xx on purpose, so that Shopify retries.
    console.error(`Catalogue webhook failed (${topic})`, error);
    return Response.json({ ok: false }, { status: 502 });
  }
}
