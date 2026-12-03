import type { Metadata } from "next";
import { Suspense } from "react";

import { CatalogueToolbar } from "@/components/catalogue/catalogue-toolbar";
import { ProductFeed } from "@/components/catalogue/product-feed";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { getProductListing } from "@/lib/product-listing";

export const metadata: Metadata = {
  title: "All posters",
  description: "Every Litwalls poster, printed on 300gsm matte paper.",
};

/** One server page. Four columns at the widest step, so this is six full rows. */
const PAGE_SIZE = 24;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    sort?: string | string[];
    format?: string | string[];
    collection?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const sort = first(query.sort);

  const listing = await getProductListing({
    sort,
    format: first(query.format),
    collection: first(query.collection),
    pageSize: PAGE_SIZE,
  });
  const filtered = Boolean(listing.format || listing.collection);

  return (
    <Container className="py-12 lg:py-16">
      <header className="max-w-2xl">
        <h1 className="font-display text-5xl text-ink-950 sm:text-6xl">
          All posters
        </h1>
        <p className="mt-3 text-ink-600 text-pretty">
          Every print we make, on 300gsm matte paper. Mix and match any designs.
          The bundle discount applies across the whole catalogue.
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
    </Container>
  );
}
