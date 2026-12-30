"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { StockAlertForm } from "@/components/product/stock-alert-form";
import { DeliveryCost } from "@/components/product/delivery-cost";
import { OffersBlock } from "@/components/product/offers-block";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { BorderChoice } from "@/components/product/border-choice";
import { QuantityStepper } from "@/components/product/quantity-stepper";
import { trackGaAddToCart } from "@/lib/analytics/google-analytics";
import { trackAddToCart } from "@/lib/analytics/shopify";
import { trackMetaAddToCart } from "@/lib/analytics/meta-pixel";
import { startCheckout } from "@/lib/checkout/start-checkout";
import { printSizeForOption } from "@/lib/custom-poster";
import { formatMoney } from "@/lib/money";
import { addItem } from "@/lib/shopify/actions";
import { useCart } from "@/components/cart/cart-provider";
import { giftNeedsPhotos, subtotalAfterBundle } from "@/lib/offers";
import { hasBorderChoice, NO_BORDER, WHITE_BORDER } from "@/lib/poster-border";
import {
  hasSizeChoice,
  SIZE_OPTION,
  sizeOptions,
  variantForSize,
  type Product,
  type ProductVariant,
} from "@/lib/shopify/types";

/** The size a variant represents, for display beside the legend. */
function sizeOf(variant: ProductVariant): string {
  return (
    variant.selectedOptions.find((option) => option.name === SIZE_OPTION)
      ?.value ?? variant.title
  );
}

export function AddToCart({
  product,
  variant,
  available,
  sizeGuide,
  className,
  children,
}: {
  product: Product;
  /** The initially selected variant — the cheapest, for multi-size products. */
  variant: ProductVariant | null;
  available: boolean;
  sizeGuide?: React.ReactNode;
  className: string;
  children: React.ReactNode;
}) {
  // Selection lives here because everything downstream of it — price,
  // the sticky bar, what actually goes in the basket — has to move together.
  // Splitting the selector out would mean four places reading a value that
  // must never disagree.
  const [selectedId, setSelectedId] = useState<string | null>(variant?.id ?? null);
  const selected =
    product.variants.nodes.find((v) => v.id === selectedId) ?? variant;
  const displayPrice = selected?.price ?? product.priceRange.minVariantPrice;
  const offers = (
    <div className="mt-3 md:max-xl:col-span-2 md:max-xl:mt-0">
      <OffersBlock product={product} price={displayPrice} />
    </div>
  );

  const sizes = sizeOptions(product);
  const showSizes = hasSizeChoice(product) && sizes.length > 1;
  // Only show a per-size price when sizes actually differ in price — otherwise
  // it's noise repeated four times.
  const priceVaries =
    product.priceRange.minVariantPrice.amount !==
    product.priceRange.maxVariantPrice.amount;

  const merchandiseId = selected?.id ?? null;
  const [quantity, setQuantity] = useState(1);
  const [noBorder, setNoBorder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [buying, setBuying] = useState(false);
  const { refresh, open, openAfterAdd } = useCart();
  const router = useRouter();

  const chooseSize = (size: string) => {
    const match = variantForSize(product, size);
    if (!match) return;
    setSelectedId(match.id);
    setError(null);
  };

  // Drives the sticky mobile bar: it appears only once the real buttons have
  // scrolled away, so the two are never on screen competing with each other.
  const [showSticky, setShowSticky] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = actionsRef.current;
    if (!node) return;

    const phone = window.matchMedia("(width < 640px)");
    const updateSticky = () => {
      setShowSticky(phone.matches && node.getBoundingClientRect().bottom <= 72);
    };
    const frame = window.requestAnimationFrame(updateSticky);
    window.addEventListener("scroll", updateSticky, { passive: true });
    window.addEventListener("resize", updateSticky);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updateSticky);
      window.removeEventListener("resize", updateSticky);
    };
  }, [available, merchandiseId]);

  if (!available || !merchandiseId) {
    return (
      <>
        <section className={className}>
          {children}
          <Button disabled variant="secondary" size="lg" className="w-full">
            Sold out
          </Button>

          {/* Someone who wanted this specific poster enough to reach this page is
              the highest-intent visitor there is, and the page used to ask them
              to remember to come back on their own. */}
          <div className="rounded-card border border-ink-200 bg-white p-4">
            <p className="text-sm font-medium text-ink-950">
              Tell me when it&apos;s back
            </p>
            <p className="mt-1 text-sm text-ink-600 text-pretty">
              We print to order, so this one usually returns within a week. Leave
              your email and you&apos;ll be first to know.
            </p>
            <StockAlertForm productHandle={product.handle} />
          </div>
          {sizeGuide}
        </section>
        {offers}
      </>
    );
  }

  const submit = (then: "drawer" | "checkout", trigger: HTMLButtonElement) => {
    setError(null);
    if (then === "checkout") setBuying(true);

    startTransition(async () => {
      const result = await addItem(merchandiseId, quantity, noBorder);

      if (!result.ok) {
        setBuying(false);
        setError(result.message);
        return;
      }

      const cart = then === "drawer"
        ? await openAfterAdd({
            trigger,
            image: document.querySelector<HTMLImageElement>("#main [data-product-gallery-image]"),
          })
        : await refresh();

      // After refresh so the event carries Shopify's real cart id, and after
      // the ok check so a failed add is never counted. "Buy now" adds a line
      // too, so both paths report it.
      if (cart) {
        // `selected`, not the prop: revenue has to be attributed to the size
        // the customer actually bought.
        trackAddToCart(cart, product, selected, quantity);
        trackMetaAddToCart(product, selected, quantity);
        trackGaAddToCart(product, selected, quantity);
      }

      // An order that has just earned the free prints stops at the cart, where
      // their photos are added, rather than going straight past them.
      const giftFirst = then === "checkout" && giftNeedsPhotos(cart) !== null;

      if (then === "checkout" && !giftFirst) {
        if (cart?.checkoutUrl) {
          // Razorpay, or Shopify if that can't open. Analytics fire inside.
          const outcome = await startCheckout(cart);

          // Shopify navigates away, so the button can stay in its loading
          // state. Razorpay opens an overlay over this page, so it must not.
          if (outcome.via !== "shopify") setBuying(false);
          return;
        }
        setBuying(false);
        setError("Could not start checkout. Please try again.");
        return;
      }

      setBuying(false);
      router.refresh();
      if (giftFirst) open();
    });
  };

  const busy = pending || buying;

  /** "A5 · White border", for the phone bar. */
  const chosen = [
    showSizes && selected ? sizeOf(selected) : null,
    hasBorderChoice(product) ? (noBorder ? NO_BORDER : WHITE_BORDER) : null,
  ].filter(Boolean).join(" · ");

  const displayCompareAt =
    selected?.compareAtPrice ?? product.compareAtPriceRange.minVariantPrice;

  return (
    <>
      <section className={className}>
        {/* Side by side on a phone, so the price is on the first screen even
            inside Instagram's browser, whose own bars take a good part of it. */}
        <div className="space-y-2.5 sm:space-y-2">
          <div className="flex items-baseline justify-between gap-4 sm:block sm:space-y-4">
            {children}
            <Price
              price={displayPrice}
              compareAt={displayCompareAt}
              size="xl"
              stackOnPhone
              className="shrink-0"
            />
          </div>
          <DeliveryCost
            subtotal={subtotalAfterBundle(product, Number(displayPrice.amount), quantity)}
            currencyCode={displayPrice.currencyCode}
          />
        </div>

        {showSizes ? (
          <fieldset className="@container">
            <legend className="sr-only">Size</legend>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p aria-hidden="true" className="flex items-baseline gap-2 text-sm font-medium text-ink-900">
                Size
                {selected ? (
                  <span className="font-normal text-ink-500">{sizeOf(selected)}</span>
                ) : null}
              </p>
              {sizeGuide}
            </div>
            <div className="grid grid-cols-2 gap-2 @min-[25rem]:grid-cols-4">
              {sizes.map((size) => {
                const candidate = variantForSize(product, size);
                const isSelected = candidate?.id === selected?.id;
                const soldOut = candidate ? !candidate.availableForSale : true;
                const dimension = printSizeForOption(size)?.mm;

                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => chooseSize(size)}
                    disabled={busy || !candidate || soldOut}
                    aria-pressed={isSelected}
                    className={`flex flex-col gap-0.5 rounded-card border px-2 py-2.5 text-left transition-colors disabled:cursor-not-allowed xl:px-3 ${
                      isSelected
                        ? "border-ink-900 bg-ink-900 text-paper"
                        : "border-ink-200 text-ink-800 hover:border-ink-400"
                    } ${soldOut && !isSelected ? "opacity-45" : ""}`}
                  >
                    <span className="text-sm font-medium">{size}</span>
                    {soldOut ? (
                      <span
                        className={`text-[11px] ${isSelected ? "text-paper/70" : "text-ink-400"}`}
                      >
                        Sold out
                      </span>
                    ) : (
                      <>
                        {dimension ? (
                          <span
                            className={`text-[11px] ${isSelected ? "text-paper/70" : "text-ink-500"}`}
                          >
                            {dimension}
                          </span>
                        ) : null}
                        {priceVaries && candidate ? (
                          <span
                            className={`mt-auto text-[11px] font-medium ${isSelected ? "text-paper" : "text-ink-700"}`}
                          >
                            {formatMoney(candidate.price)}
                          </span>
                        ) : null}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : sizeGuide}

        {hasBorderChoice(product) ? (
          <BorderChoice
            noBorder={noBorder}
            onChange={setNoBorder}
            disabled={busy}
            optionClassName={(selected) =>
              selected
                ? "border-ink-900 bg-ink-900 text-paper"
                : "border-ink-200 text-ink-800 hover:border-ink-400"
            }
          />
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {/* No upper limit: posters are printed to order and Shopify doesn't
              track their stock. Its leftover counts must not be read as one;
              a 1 on some sizes stopped "+" from working at all. */}
          <QuantityStepper value={quantity} onChange={setQuantity} disabled={busy} />
          <p className="flex items-center gap-1.5 text-sm text-ink-600">
            <span className="size-1.5 rounded-full bg-success" />
            In stock
          </p>
        </div>

        <div ref={actionsRef} className="grid grid-cols-2 gap-2.5">
          <Button
            size="md"
            className="min-w-0 px-2.5 text-center leading-tight sm:h-12"
            disabled={busy}
            onClick={(event) => submit("drawer", event.currentTarget)}
          >
            {pending && !buying ? "Adding…" : "Add to cart"}
          </Button>
          <Button
            size="md"
            variant="secondary"
            className="min-w-0 px-2.5 text-center leading-tight sm:h-12"
            disabled={busy}
            onClick={(event) => submit("checkout", event.currentTarget)}
          >
            {buying ? "Starting checkout…" : "Buy now"}
          </Button>
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-brand-700">
            {error}
          </p>
        ) : null}
      </section>

      {offers}

      {/* On a phone the buy button is a screen or two above the fold by the
          time anyone has read the description — this keeps it one thumb-reach
          away for the whole page. */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-paper/95 backdrop-blur-md transition-transform duration-300 ease-out-soft sm:hidden ${
          showSticky ? "translate-y-0" : "translate-y-full"
        }`}
        // Hidden from assistive tech and keyboard when off-screen: the real
        // buttons are still in the page, and a duplicate would be a trap.
        aria-hidden={!showSticky}
        inert={!showSticky}
      >
        <div className="flex items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1">
            {/* What will be added, not the poster's name: a long name pushed
                the size out of sight. */}
            <p className="truncate text-xs text-ink-600">{chosen || product.title}</p>
            <Price
              price={selected?.price ?? product.priceRange.minVariantPrice}
              compareAt={selected?.compareAtPrice}
              showDiscount={false}
              className="mt-0.5"
            />
          </div>
          <Button
            size="lg"
            className="shrink-0 px-7"
            disabled={busy}
            onClick={(event) => submit("drawer", event.currentTarget)}
          >
            {pending && !buying ? "Adding…" : "Add to cart"}
          </Button>
        </div>
      </div>
    </>
  );
}
