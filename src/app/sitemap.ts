import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/site";
import { SPLIT_PATH } from "@/lib/split-seo";
import {
  getAllCollections,
  getSitemapProducts,
} from "@/lib/shopify/products";

/**
 * Every URL worth crawling, built from Shopify rather than maintained by hand.
 *
 * Products carry the highest priority because they are what long-tail search
 * actually lands on ("interstellar poster india"), and they change most often
 * — a poster going out of stock changes the page. The written pages are last:
 * they matter for trust, not for acquisition.
 *
 * `lastModified` is real. It used to be the build time on all ~600 URLs, and a
 * lastmod that changes on every deploy teaches Google to ignore the field. A
 * product reports Shopify's `updatedAt`; catalogue pages report the newest
 * product edit, since that is when their listing last changed; the written
 * pages report nothing rather than a date that isn't true.
 *
 * Each product also lists its main image. For a poster shop, Google Images is a
 * real way in, and an image sitemap is how a picture gets tied to its page.
 *
 * Deliberately omitted: `/account` and `/search`. The first is per-customer and
 * behind a sign-in, and the second generates unbounded query-string URLs that
 * dilute the crawl budget across pages with no unique content of their own.
 */

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, collections] = await Promise.all([
    getSitemapProducts(),
    getAllCollections(),
  ]);

  const latest = products.reduce<Date | undefined>((newest, product) => {
    const updated = new Date(product.updatedAt);
    if (Number.isNaN(updated.getTime())) return newest;
    return !newest || updated > newest ? updated : newest;
  }, undefined);

  const productPages: MetadataRoute.Sitemap = products.map((product) => ({
    url: absoluteUrl(`/products/${product.handle}`),
    lastModified: product.updatedAt,
    changeFrequency: "weekly",
    priority: 0.8,
    ...(product.image ? { images: [product.image] } : {}),
  }));

  const collectionPages: MetadataRoute.Sitemap = collections.map(
    (collection) => ({
      url: absoluteUrl(`/collections/${collection.handle}`),
      lastModified: latest,
      changeFrequency: "weekly",
      priority: 0.8,
    }),
  );

  const catalogue = (path: string, priority: number) => ({
    url: absoluteUrl(path),
    lastModified: latest,
    changeFrequency: "daily" as const,
    priority,
  });

  const written = (path: string, priority: number) => ({
    url: absoluteUrl(path),
    changeFrequency: "monthly" as const,
    priority,
  });

  const staticPages: MetadataRoute.Sitemap = [
    catalogue("/", 1),
    catalogue("/products", 0.9),
    catalogue(SPLIT_PATH, 0.8),
    catalogue("/collections", 0.8),
    catalogue("/custom", 0.8),
    written("/poster-sizes", 0.6),
    written("/bulk", 0.6),
    written("/about", 0.5),
    written("/contact", 0.5),
    written("/shipping", 0.4),
    written("/returns", 0.4),
    written("/privacy", 0.2),
    written("/terms", 0.2),
  ];

  return [...staticPages, ...collectionPages, ...productPages];
}
