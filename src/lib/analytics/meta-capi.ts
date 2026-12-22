import "server-only";

import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { after } from "next/server";

import { META_PIXEL_ID } from "@/lib/analytics/meta-config";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import { SITE_URL } from "@/lib/site";

/**
 * Meta Conversions API: the server-side copy of the Purchase event.
 *
 * The browser pixel's Purchase (PurchaseTracker on /checkout/complete) is lost
 * whenever an ad blocker, a strict browser or a closed tab stops it. This sends
 * the same event from our server as well. Meta keeps one of the two, because
 * both carry the same event id (`purchase.orderId`) and event name. See
 * https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events
 *
 * Off unless `META_CAPI_ACCESS_TOKEN` is set (Events Manager → Litwalls Website
 * Pixel → Settings → Conversions API → Generate access token). The token is a
 * server secret: never `NEXT_PUBLIC_`.
 *
 * `META_CAPI_TEST_EVENT_CODE` (optional) sends the events to Events Manager →
 * Test events instead of live reporting. Remove it once checked.
 */

/** Newest Graph API version Meta accepted on 2026-12-23. */
const GRAPH_VERSION = "v27.0";

export function isMetaCapiConfigured(): boolean {
  return Boolean(META_PIXEL_ID && process.env.META_CAPI_ACCESS_TOKEN);
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Meta's rule: trimmed and lowercased, then hashed. */
function hashedEmail(email: string | null | undefined): string[] | undefined {
  const value = email?.trim().toLowerCase();
  return value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? [sha256(value)] : undefined;
}

/** Digits only, with the country code (India assumed for a bare 10-digit number). */
function hashedPhone(phone: string | null | undefined): string[] | undefined {
  let digits = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? [sha256(digits)] : undefined;
}

/** Lowercased, no spaces or punctuation, then hashed (city / state). */
function hashedPlace(value: string | null | undefined): string[] | undefined {
  const normal = (value ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return normal ? [sha256(normal)] : undefined;
}

function hashedZip(value: string | null | undefined): string[] | undefined {
  const normal = (value ?? "").replace(/\s/g, "");
  return /^\d{6}$/.test(normal) ? [sha256(normal)] : undefined;
}

/** What we know about the buyer. Hashed before it leaves this file; never logged. */
export type PurchaseShopper = {
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
};

/**
 * Queues the Purchase for Meta, to be sent after the response has gone out:
 * the shopper never waits on Meta, and a Meta failure never reaches them.
 *
 * Call it during the request that confirmed the order (a Server Action or a
 * Server Component render), because the IP, user agent and Meta's `_fbp` /
 * `_fbc` cookies are read from that request. Calling it again for the same
 * order (a reloaded confirmation page) is harmless: Meta drops the repeat by
 * its event id.
 */
export async function reportPurchaseToMeta(
  purchase: PurchaseSummary,
  shopper: PurchaseShopper = {},
): Promise<void> {
  if (!isMetaCapiConfigured()) return;
  if (!(purchase.value > 0) || !purchase.orderId) return;

  let ip: string | undefined;
  let userAgent: string | undefined;
  let fbp: string | undefined;
  let fbc: string | undefined;
  let sourceUrl = `${SITE_URL}/checkout/complete`;
  try {
    const [requestHeaders, requestCookies] = await Promise.all([headers(), cookies()]);
    ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || undefined;
    userAgent = requestHeaders.get("user-agent") || undefined;
    fbp = requestCookies.get("_fbp")?.value || undefined;
    fbc = requestCookies.get("_fbc")?.value || undefined;
    // The page the order was placed from, when it is one of ours.
    const referer = requestHeaders.get("referer");
    if (referer && new URL(referer).host === new URL(SITE_URL).host) sourceUrl = referer.split("#")[0];
  } catch {
    // Outside a request: send what we have.
  }

  const event = {
    event_name: "Purchase",
    event_time: Math.floor(Date.now() / 1000),
    event_id: purchase.orderId,
    action_source: "website",
    event_source_url: sourceUrl,
    user_data: {
      em: hashedEmail(shopper.email),
      ph: hashedPhone(shopper.phone),
      ct: hashedPlace(shopper.city),
      st: hashedPlace(shopper.state),
      zp: hashedZip(shopper.pincode),
      country: [sha256("in")],
      client_ip_address: ip,
      client_user_agent: userAgent,
      fbp,
      fbc,
    },
    custom_data: {
      currency: purchase.currency,
      value: purchase.value,
      order_id: purchase.orderId,
      content_type: "product",
      content_ids: purchase.items.map((item) => item.variantGid),
      contents: purchase.items.map((item) => ({
        id: item.variantGid,
        quantity: item.quantity,
        item_price: item.price,
      })),
      num_items: purchase.items.reduce((sum, item) => sum + item.quantity, 0),
    },
  };

  const testCode = process.env.META_CAPI_TEST_EVENT_CODE?.trim();
  const body = JSON.stringify({
    data: [event],
    ...(testCode ? { test_event_code: testCode } : {}),
    access_token: process.env.META_CAPI_ACCESS_TOKEN,
  });

  after(async () => {
    try {
      const response = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${META_PIXEL_ID}/events`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) {
        // Meta's error text never contains the token or the hashed data.
        console.error(
          `Meta CAPI Purchase ${purchase.orderId} failed (${response.status}):`,
          (await response.text().catch(() => "")).slice(0, 500),
        );
      }
    } catch (error) {
      console.error(`Meta CAPI Purchase ${purchase.orderId} failed:`, error);
    }
  });
}
