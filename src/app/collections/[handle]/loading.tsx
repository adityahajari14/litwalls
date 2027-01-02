import { ProductGridSkeleton } from "@/components/product-grid";
import { Container } from "@/components/ui/container";
import { StartAtTop } from "@/components/ui/start-at-top";

/**
 * Mirrors the collection header band, the chip row and the grid, so the page
 * does not visibly re-flow when the real content arrives.
 */
export default function Loading() {
  return (
    <Container className="pt-4 pb-8 sm:py-8 lg:py-12">
      <StartAtTop />
      <div className="mb-2.5 h-5 w-32 animate-pulse rounded-full bg-ink-100 sm:mb-4 lg:hidden" />
      <div className="min-h-27 animate-pulse rounded-card bg-ink-100 sm:min-h-44 md:min-h-64 lg:min-h-80" />
      <div aria-hidden className="mt-3 flex gap-2 overflow-hidden sm:mt-6">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-9 w-24 shrink-0 animate-pulse rounded-full bg-ink-100"
          />
        ))}
      </div>
      <div className="mt-2 h-11 animate-pulse rounded-full bg-ink-100 sm:mt-6 sm:h-16 sm:rounded-card" />
      <div className="mt-4 sm:mt-10">
        <ProductGridSkeleton count={8} />
      </div>
    </Container>
  );
}
