import type { Metadata } from "next";

import { JsonLd } from "@/components/json-ld";
import { Categories } from "@/components/home/categories";
import { ClosingCta } from "@/components/home/closing-cta";
import { CustomPrints } from "@/components/home/custom-prints";
import { Faq } from "@/components/home/faq";
import { Hero } from "@/components/home/hero";
import { Offers } from "@/components/home/offers";
import { ProductGridSection } from "@/components/home/product-grid-section";
import { Reviews } from "@/components/home/reviews";
import { TrustStrip } from "@/components/home/trust-strip";
import { SPLIT_HREF } from "@/lib/links";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { ENTRY_PRICE } from "@/lib/pricing";
import { getReviewSummary } from "@/lib/reviews";
import { organizationSchema, pageMetadata, websiteSchema } from "@/lib/seo";
import {
  getAllCollections,
  getCustomProducts,
  getSplitProducts,
  getStandardProducts,
} from "@/lib/shopify/products";

/**
 * Leads with the term the page should rank for ("wall posters online India"),
 * then the brand. The tagline lives on in the OG card and the hero.
 */
export const metadata: Metadata = pageMetadata({
  title: `Wall Posters Online in India from ₹${ENTRY_PRICE} | Litwalls`,
  absoluteTitle: true,
  description: `Wall posters online in India: anime, F1, cars, Marvel, movie, music and custom photo posters on 300gsm matte, from ₹${ENTRY_PRICE}. Free delivery over ₹${FREE_SHIPPING_THRESHOLD}, COD.`,
  path: "/",
});

/** Up to five products per homepage shelf, in one desktop row. */
const SHELF_SIZE = 5;

/**
 * Every shelf on this page is the same component with the same card, so the
 * page reads as one catalogue rather than a stack of differently-built
 * sections. Custom prints are ordinary Shopify products — mockups, variants,
 * prices — so they get the ordinary product grid too; only their product page
 * differs, because only their fulfilment does.
 *
 * Order: want it (best sellers) → get more for less (offers) → find your thing
 * (collections and the other ranges) → doubts answered. Custom prints sit low
 * because an upload is a bigger ask than picking a poster.
 */
export default async function Home() {
  const [collections, customProducts, splitProducts, bestSellers, newArrivals, reviewSummary] =
    await Promise.all([
      getAllCollections(),
      getCustomProducts(SHELF_SIZE),
      // Split posters live in Shopify like anything else. Until they're
      // published the shelf simply doesn't render. Custom split posters are
      // excluded here — the customer-upload range only appears in "Design your
      // own" on this page.
      getSplitProducts(SHELF_SIZE),
      getStandardProducts({ first: SHELF_SIZE, sortKey: "BEST_SELLING" }),
      getStandardProducts({
        first: SHELF_SIZE,
        sortKey: "CREATED_AT",
        reverse: true,
      }),
      getReviewSummary(),
    ]);

  return (
    <>
      <JsonLd data={organizationSchema()} />
      <JsonLd data={websiteSchema()} />
      <Hero reviews={reviewSummary.reviews} summary={reviewSummary} />
      <TrustStrip />

      {bestSellers.length > 0 ? (
        <ProductGridSection
          title="Best sellers"
          subtitle="Our most popular prints."
          href="/products"
          products={bestSellers}
          desktopColumns={5}
          mobileProductLimit={4}
          compactSizeSelector
        />
      ) : null}

      <Offers />

      {collections.length > 0 ? <Categories collections={collections} /> : null}

      {splitProducts.length > 0 ? (
        <ProductGridSection
          id="split-posters"
          title="Split posters"
          subtitle="One image, split across three panels, for a larger wall display."
          href={SPLIT_HREF}
          products={splitProducts}
          desktopColumns={5}
          mobileProductLimit={4}
          compactSizeSelector
          tone="white"
        />
      ) : null}

      {newArrivals.length > 0 ? (
        <ProductGridSection
          title="New arrivals"
          subtitle="Recently added to the collection."
          href="/products"
          products={newArrivals}
          desktopColumns={5}
          mobileProductLimit={4}
          compactSizeSelector
        />
      ) : null}

      <CustomPrints products={customProducts} />

      {/* Renders nothing until Judge.me credentials are set — see
          getReviewSummary. Never invents social proof. */}
      <Reviews
        reviews={reviewSummary.reviews}
        count={reviewSummary.count}
        average={reviewSummary.average}
      />

      <Faq />
      <ClosingCta />
    </>
  );
}
