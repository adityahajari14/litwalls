import "server-only";

import { getSitemapProducts } from "@/lib/shopify/products";

/**
 * IndexNow: how Bing (and Yandex, Seznam, Naver) learns about new and changed
 * pages without a Bing Webmaster Tools account.
 *
 * The key is public by design. It is served at /<key>.txt from `public/`, and
 * that file is what proves the submissions come from this site. Changing the
 * key means renaming that file too.
 *
 * Bing matters beyond Bing: ChatGPT search and Copilot answer from its index.
 */
export const INDEXNOW_KEY = "f0b4c689bacb9651cb04fe63af2c7975";

/**
 * The live host. Fixed rather than read from SITE_URL, whose fallback is the
 * bare domain: IndexNow rejects URLs whose host doesn't match `host`, and the
 * site redirects litwalls.in to www.
 */
const HOST = "www.litwalls.in";

/** Submits up to 10,000 URLs in one request. Returns the HTTP status. */
export async function submitToIndexNow(urls: string[]): Promise<number | null> {
  const urlList = urls
    .map((url) => url.replace(/^https:\/\/litwalls\.in/, `https://${HOST}`))
    .filter((url) => url.startsWith(`https://${HOST}/`))
    .slice(0, 10_000);
  if (urlList.length === 0) return null;

  const response = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: HOST,
      key: INDEXNOW_KEY,
      keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`,
      urlList,
    }),
    cache: "no-store",
  });
  return response.status;
}

/**
 * Product pages Shopify changed in the last `hours`, submitted to IndexNow.
 *
 * Only changed URLs: IndexNow is for telling engines what moved, and
 * resubmitting the whole catalogue every day is what gets a key throttled.
 */
export async function submitRecentProducts(hours: number) {
  const since = Date.now() - hours * 60 * 60 * 1000;
  const products = await getSitemapProducts();
  const urls = products
    .filter((product) => new Date(product.updatedAt).getTime() >= since)
    .map((product) => `https://${HOST}/products/${product.handle}`);

  const status = urls.length > 0 ? await submitToIndexNow(urls) : null;
  return { submitted: urls.length, status };
}
