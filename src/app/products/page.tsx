import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CatalogueToolbar } from "@/components/catalogue/catalogue-toolbar";
import { ProductFeed } from "@/components/catalogue/product-feed";
import { JsonLd } from "@/components/json-ld";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { ENTRY_PRICE } from "@/lib/pricing";
import { getProductListing } from "@/lib/product-listing";
import { displayTitle } from "@/lib/product";
import { pageMetadata, WEBSITE_ID } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { SPLIT_PATH, SPLIT_SEO } from "@/lib/split-seo";

type SearchParams = {
  sort?: string | string[];
  format?: string | string[];
  collection?: string | string[];
};

const firstValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** The split view is its own landing page; see lib/split-seo. */
function isSplitView(query: SearchParams) {
  return firstValue(query.format) === "split";
}

// Two canonical pages live at this route. The split view (with any sort or
// collection on top of it) canonicalises to ?format=split; every other ?sort=,
// ?format= and ?collection= view canonicalises to /products, so filtered
// variants don't split either page's ranking between them.
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  if (isSplitView(await searchParams)) {
    return pageMetadata({
      title: SPLIT_SEO.title,
      description: SPLIT_SEO.description,
      path: SPLIT_PATH,
    });
  }

  return pageMetadata({
    title: "All Wall Posters – Anime, F1, Cars, Marvel & More",
    description: `Shop every Litwalls wall poster and split poster set: anime, F1, cars, Marvel, DC, movies, music and more. 300gsm matte from ₹${ENTRY_PRICE}. Free delivery over ₹${FREE_SHIPPING_THRESHOLD}.`,
    path: "/products",
  });
}

/** One server page. Four columns at the widest step, so this is six full rows. */
const PAGE_SIZE = 24;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const first = firstValue;
  const sort = first(query.sort);
  const splitView = isSplitView(query);

  const listing = await getProductListing({
    sort,
    format: first(query.format),
    collection: first(query.collection),
    pageSize: PAGE_SIZE,
  });
  const filtered = Boolean(listing.format || listing.collection);

  const splitSchemas = splitView
    ? [
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Split Posters",
          description: SPLIT_SEO.description,
          url: absoluteUrl(SPLIT_PATH),
          isPartOf: { "@id": WEBSITE_ID },
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: listing.total,
            itemListElement: listing.products.map((product, index) => ({
              "@type": "ListItem",
              position: index + 1,
              url: absoluteUrl(`/products/${product.handle}`),
              name: displayTitle(product),
            })),
          },
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
            { "@type": "ListItem", position: 2, name: "All posters", item: absoluteUrl("/products") },
            { "@type": "ListItem", position: 3, name: "Split posters", item: absoluteUrl(SPLIT_PATH) },
          ],
        },
      ]
    : [];

  return (
    <Container className="py-12 lg:py-16">
      {splitSchemas.map((schema) => (
        <JsonLd key={schema["@type"]} data={schema} />
      ))}

      <header className="max-w-2xl">
        <h1 className="font-display text-5xl text-ink-950 sm:text-6xl">
          {splitView ? SPLIT_SEO.heading : "All posters"}
        </h1>
        <p className="mt-3 text-ink-600 text-pretty">
          {splitView
            ? SPLIT_SEO.lead
            : "Every print we make, on 300gsm matte paper. Mix and match any designs. The bundle discount applies across the whole catalogue."}
        </p>
      </header>

      {/* useSearchParams inside the toolbar and feed opts them out of
          prerendering; the boundary keeps that from reaching the header above. */}
      <Suspense fallback={<div className="mt-10 h-32" />}>
        <div className="mt-10">
          <CatalogueToolbar
            total={listing.total}
            showing={listing.products.length}
            formats={listing.formats}
            formatTotal={listing.formatTotal}
            collections={listing.collections}
            activeFormat={listing.format}
            activeCollection={listing.collection}
          />
        </div>

        <div className="mt-10">
          {listing.products.length === 0 ? (
            <div className="py-8">
              <p className="text-ink-900">
                {filtered
                  ? "No posters match those filters."
                  : "No products yet."}
              </p>
              <p className="mt-1 text-ink-600 text-pretty">
                {filtered
                  ? "Try another print type or collection."
                  : "Add some in your Shopify admin and they'll appear here."}
              </p>
              {filtered ? (
                <div className="mt-6 flex flex-wrap gap-3">
                  <ButtonLink href="/products" variant="ghost">
                    Clear filters
                  </ButtonLink>
                  <ButtonLink href="/custom">Make a custom poster</ButtonLink>
                </div>
              ) : null}
            </div>
          ) : (
            <ProductFeed
              key={`${sort ?? ""}|${listing.format ?? ""}|${listing.collection ?? ""}`}
              initialProducts={listing.products}
              initialCursor={listing.endCursor}
              initialHasNextPage={listing.hasNextPage}
              pageSize={PAGE_SIZE}
            />
          )}
        </div>
      </Suspense>

      {/* Visible copy for "split posters" searches, under the grid so the
          products stay first. */}
      {splitView ? (
        <section
          aria-labelledby="split-about"
          className="mt-16 max-w-3xl border-t border-ink-200 pt-8"
        >
          <h2 id="split-about" className="font-display text-2xl text-ink-950">
            About split posters
          </h2>
          <p className="mt-3 text-sm/6 text-ink-600 text-pretty">{SPLIT_SEO.intro}</p>
          <p className="mt-3 text-sm/6 text-ink-600 text-pretty">
            Not sure which size fits your wall? See the{" "}
            <Link href="/poster-sizes" className="font-medium text-brand-700 underline underline-offset-4">
              poster size guide
            </Link>
            .
          </p>
        </section>
      ) : null}
    </Container>
  );
}
