import { submitRecentProducts } from "@/lib/indexnow";
import { syncAllBundleLists } from "@/lib/shopify/bundle-lists";

/**
 * The daily backstop for the catalogue webhook: puts every product on the
 * bundle list its tags call for (see shopify/bundle-lists.ts).
 *
 *   GET /api/catalog/sync
 *   Authorization: Bearer $CRON_SECRET
 *
 * vercel.json runs it daily. Without the secret the route is off: it would
 * otherwise let anyone trigger a burst of Admin API calls.
 *
 * It also tells Bing (through IndexNow) about every product edited since the
 * last run. That step can fail without failing the sync.
 */

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return Response.json({ ok: false, error: "Not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // A little over a day, so a late cron run doesn't leave a gap.
  const indexNow = await submitRecentProducts(26).catch((error) => {
    console.error("IndexNow submission failed", error);
    return { submitted: 0, status: null };
  });

  try {
    const summary = await syncAllBundleLists();
    if (!summary) {
      return Response.json(
        { ok: false, error: "The bundle lists don't exist yet" },
        { status: 409 },
      );
    }
    return Response.json({ ok: true, ...summary, indexNow });
  } catch (error) {
    console.error("Bundle list sync failed", error);
    return Response.json({ ok: false }, { status: 502 });
  }
}
