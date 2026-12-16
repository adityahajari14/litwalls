import { CheckIcon } from "@/components/icons";
import { ReviewMedia } from "@/components/product/review-media";
import { WriteReview } from "@/components/product/write-review";
import { Container } from "@/components/ui/container";
import { Rating, Star } from "@/components/ui/rating";
import { cn } from "@/lib/cn";
import type { Review, ReviewSummary } from "@/lib/reviews";

const SECTION =
  "scroll-mt-24 border-t border-ink-100 bg-ink-50 py-12 sm:py-16 lg:py-20";
const EYEBROW =
  "text-xs font-semibold tracking-[0.18em] text-brand-600 uppercase";

function ReviewCard({ review }: { review: Review }) {
  return (
    <li className="break-inside-avoid rounded-card border border-ink-200/80 bg-white p-5 shadow-card sm:p-6">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-950 font-display text-xl text-paper"
        >
          {Array.from(review.name)[0]?.toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink-950">
            {review.name}
          </p>
          {review.verified || review.createdAt ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-500">
              {review.verified ? (
                <span className="flex items-center gap-1 font-medium text-success">
                  <CheckIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  Verified purchase
                </span>
              ) : null}
              {review.verified && review.createdAt ? (
                <span aria-hidden="true">·</span>
              ) : null}
              {review.createdAt ? (
                <time dateTime={review.createdAt}>
                  {new Date(review.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: "Asia/Kolkata",
                  })}
                </time>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      <Rating rating={review.rating} hideValue className="mt-4" />

      {review.title ? (
        <h3 className="mt-3 font-semibold text-ink-950 text-balance">
          {review.title}
        </h3>
      ) : null}

      <p
        className={cn(
          "text-sm/6 break-words whitespace-pre-line text-ink-600 text-pretty",
          review.title ? "mt-1.5" : "mt-3",
        )}
      >
        {review.body}
      </p>

      <ReviewMedia
        name={review.name}
        pictures={review.pictures}
        video={review.video}
      />
    </li>
  );
}

/**
 * Reviews for this poster, below the buy rail.
 *
 * With none yet, it is an invitation to write the first one: stars to tap, no
 * "0 reviews", nothing that advertises the absence.
 *
 * The distribution bars are here because a rating with no shape behind it is
 * the thing shoppers have learned to discount. Seeing that 38 of 41 reviews
 * are five stars and three are not is more persuasive than "4.8" on its own.
 */
export function ProductReviews({
  summary,
  handle,
}: {
  summary: ReviewSummary;
  handle: string;
}) {
  const { reviews, count, average, distribution } = summary;

  if (count === 0) {
    return (
      <section id="reviews" aria-labelledby="reviews-title" className={SECTION}>
        <Container>
          <div className="mx-auto max-w-2xl rounded-card border border-ink-200/80 bg-white px-5 py-10 text-center shadow-card sm:px-12 sm:py-14">
            <p className={EYEBROW}>Reviews</p>
            <h2
              id="reviews-title"
              className="mt-3 font-display text-4xl leading-none text-balance text-ink-950 sm:text-5xl"
            >
              How does it look on your wall?
            </h2>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink-600 text-pretty">
              Be the first to review this poster and help someone else pick
              theirs.
            </p>
            <WriteReview handle={handle} invite className="mt-6" />
          </div>
        </Container>
      </section>
    );
  }

  const buckets = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    total: distribution[stars - 1],
  }));

  return (
    <section id="reviews" aria-labelledby="reviews-title" className={SECTION}>
      <Container>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-12">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className={EYEBROW}>Reviews</p>
            <h2
              id="reviews-title"
              className="mt-2 font-display text-4xl leading-none text-ink-950 sm:text-5xl"
            >
              From their walls
            </h2>

            <div className="mt-6 rounded-card border border-ink-200/80 bg-white p-6 shadow-card">
              <div className="flex items-center gap-4">
                <p className="font-display text-7xl leading-none text-ink-950 tabular-nums">
                  {average.toFixed(1)}
                </p>
                <div>
                  <Rating rating={average} hideValue starClassName="size-5" />
                  <p className="mt-1.5 text-xs text-ink-500">
                    Based on {count.toLocaleString("en-IN")} review
                    {count === 1 ? "" : "s"}
                  </p>
                </div>
              </div>

              <ul className="mt-6 space-y-2 border-t border-ink-100 pt-5">
                {buckets.map((bucket) => (
                  <li key={bucket.stars} className="flex items-center gap-3">
                    <span className="flex w-7 shrink-0 items-center gap-1 text-xs font-medium text-ink-700 tabular-nums">
                      {bucket.stars}
                      <Star className="size-3.5 text-ink-300" />
                      <span className="sr-only">
                        {bucket.stars === 1 ? "star" : "stars"}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100"
                    >
                      <span
                        className="block h-full rounded-full bg-brand-500"
                        style={{ width: `${(bucket.total / count) * 100}%` }}
                      />
                    </span>
                    <span className="w-5 shrink-0 text-right text-xs text-ink-500 tabular-nums">
                      {bucket.total}
                    </span>
                  </li>
                ))}
              </ul>

              <WriteReview handle={handle} className="mt-6" />
            </div>
          </div>

          {reviews.length > 0 ? (
            <ul
              className={cn(
                "space-y-4",
                reviews.length > 1
                  ? "xl:columns-2 xl:gap-4"
                  : "max-w-2xl",
              )}
            >
              {reviews.map((review) => (
                <ReviewCard key={review.id} review={review} />
              ))}
            </ul>
          ) : null}
        </div>
      </Container>
    </section>
  );
}
