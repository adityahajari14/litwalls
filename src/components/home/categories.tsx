import { CollectionCard } from "@/components/collection-card";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { ButtonLink } from "@/components/ui/button";
import { orderCollectionCards } from "@/lib/collection-covers";
import type { CollectionSummary } from "@/lib/shopify/types";

/** Below `lg` the grid is two columns, where a dozen tiles is two screens of scrolling. */
const MOBILE_LIMIT = 6;

export function Categories({ collections }: { collections: CollectionSummary[] }) {
  return (
    <section id="shop-by-collection" aria-label="Shop by collection" className="scroll-mt-24 bg-paper py-10 sm:py-14 lg:py-20">
      <Container>
        <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-brand-600 uppercase">
          Find your world
        </p>
        <SectionHeading
          title="Shop by collection"
          subtitle="Whatever you’re into, there’s a print for your wall."
          href="/collections"
          linkLabel="Explore collections"
        />

        <ul className="reveal-stagger mt-7 grid grid-cols-2 gap-3 sm:mt-9 sm:gap-6 lg:grid-cols-4">
          {orderCollectionCards(collections).map((collection, index) => (
            <li
              key={collection.id}
              className={index < MOBILE_LIMIT ? "min-w-0" : "hidden min-w-0 lg:block"}
            >
              <CollectionCard collection={collection} />
            </li>
          ))}
        </ul>

        {collections.length > MOBILE_LIMIT ? (
          <ButtonLink href="/collections" variant="ghost" className="mt-6 w-full bg-white lg:hidden">
            View all {collections.length} collections
          </ButtonLink>
        ) : null}
      </Container>
    </section>
  );
}
