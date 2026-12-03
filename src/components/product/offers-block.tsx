import { GiftIcon, TagIcon } from "@/components/icons";
import { GiftProgress } from "@/components/product/gift-progress";
import { bundleLadderFor } from "@/lib/bundle-ladder.mjs";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import {
  bundleFreeCount,
  FIRST_ORDER_CODE,
  FIRST_ORDER_DISCOUNT,
  FIRST_ORDER_MINIMUM,
  GIFT_PHOTOS,
  GIFT_THRESHOLD,
  SINGLE_BUNDLES,
  SPLIT_BUNDLES,
} from "@/lib/offers";
import type { Money, Product } from "@/lib/shopify/types";

export function OffersBlock({ product, price }: { product: Product; price: Money }) {
  const ladder = bundleLadderFor(product);
  const isSplit = ladder === "split";
  const bundles = isSplit ? SPLIT_BUNDLES : SINGLE_BUNDLES;
  const unit = isSplit ? "set" : "poster";
  const { minVariantPrice, maxVariantPrice } = product.priceRange;
  const unitPrice = Number(price.amount);
  const priceVaries = Number(minVariantPrice.amount) !== Number(maxVariantPrice.amount);

  return (
    <section
      aria-labelledby="product-offers-title"
      className="@container overflow-hidden rounded-card border border-ink-200 bg-white"
    >
      <header className="flex items-start gap-2.5 border-b border-ink-100 bg-ink-50 px-3 py-2.5 sm:px-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-800">
          <TagIcon aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 id="product-offers-title" className="font-display text-2xl leading-none text-ink-950">
            Offers
          </h2>
          {ladder ? (
            <p className="mt-1 text-xs/5 text-ink-700">
              Mix designs. Savings apply automatically in cart.
              {isSplit ? " Each set has 3 panels." : ""}
            </p>
          ) : null}
        </div>
      </header>

      <div className="space-y-2.5 p-3 sm:p-3.5">
        {ladder ? (
          <ul
            aria-label={isSplit ? "Split poster bundles" : "Single poster bundles"}
            className={cn("grid grid-cols-2 gap-2", !isSplit && "@min-[38rem]:grid-cols-4")}
          >
            {bundles.map((bundle, index) => {
              const best = index === bundles.length - 1 && bundles.length > 1;
              const effectivePrice = formatMoney({
                amount: String((unitPrice * bundle.pay) / bundle.total),
                currencyCode: price.currencyCode,
              });

              return (
                <li
                  key={bundle.code}
                  className={cn(
                    "flex min-w-0 flex-col rounded-card border px-2.5 py-2.5",
                    best ? "border-brand-300 bg-brand-50" : "border-ink-200 bg-paper",
                  )}
                >
                  <p className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-xs font-semibold text-ink-900">
                    <span>Buy {bundle.pay}</span>
                    {best ? <span className="text-[10px] leading-none font-semibold text-brand-800">Best value</span> : null}
                  </p>
                  <p className="mt-0.5 font-display text-xl leading-none text-brand-800">
                    Get {bundleFreeCount(bundle)} free
                  </p>
                  <div className="mt-1 flex grow flex-wrap items-baseline justify-between gap-x-2 text-xs/4 text-ink-700">
                    <p>Add <strong>{bundle.total} {unit}s</strong></p>
                    <p>
                      {priceVaries ? "From " : ""}
                      <strong className="font-semibold text-ink-950 tabular-nums">{effectivePrice}</strong>
                      {" each"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="rounded-card border border-brand-200 bg-brand-50/70 px-2.5 py-2.5 sm:px-3">
          <div className="flex gap-2.5">
            <GiftIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-800" />
            <div>
              <h3 className="text-sm font-semibold text-ink-950">{GIFT_PHOTOS} free photo prints</h3>
              <p className="mt-0.5 text-xs/5 text-ink-700">
                Mini pocket or retro prints on <strong>₹{GIFT_THRESHOLD}+</strong> orders after bundle discounts.
              </p>
            </div>
          </div>
          <GiftProgress />
        </div>

        <div className="flex gap-2.5 p-1">
          <TagIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-800" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-950">₹{FIRST_ORDER_DISCOUNT} off your first order</h3>
            <p className="mt-0.5 text-xs/5 text-ink-700">
              Orders of ₹{FIRST_ORDER_MINIMUM}+ · Use{" "}
              <code className="rounded-sm bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-950">{FIRST_ORDER_CODE}</code>{" "}
              at checkout
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
