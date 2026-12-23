import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProductViewTracker } from "@/components/analytics/product-view";
import { AddToCart } from "@/components/product/add-to-cart";
import { DeliveryEstimate } from "@/components/product/delivery-estimate";
import { PincodeCheck } from "@/components/product/pincode-check";
import { CustomCtaCard } from "@/components/product/custom-cta-card";
import { Gallery } from "@/components/product/gallery";
import { PaymentMarks } from "@/components/product/payment-marks";
import { SizeGuide } from "@/components/product/size-guide";
import { SizeGuideButton } from "@/components/product/size-guide-button";
import { CustomPrints } from "@/components/home/custom-prints";
import { ProductReviews } from "@/components/product/product-reviews";
import { ProductGridSection } from "@/components/home/product-grid-section";
import { Accordion, type AccordionItem } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Rating } from "@/components/ui/rating";
import { JsonLd } from "@/components/json-ld";
import {
  ArrowRightIcon,
  LeafIcon,
  ReturnIcon,
  TruckIcon,
} from "@/components/icons";
import { DAMAGE_PROOF, DISPATCH_DAYS, REPLACEMENT_WINDOW_DAYS } from "@/lib/company";
import { PRINT_SIZES, printSizeForOption } from "@/lib/custom-poster";
import { customProductConfig } from "@/lib/custom-products";
import { getProductReviews, reviewsConfigured } from "@/lib/reviews";
import { absoluteUrl } from "@/lib/site";
import {
  BASE_OPEN_GRAPH,
  offerShippingDetails,
  ORGANIZATION_ID,
} from "@/lib/seo";
import {
  primaryCollection,
  productMetaDescription,
  productMetaTitle,
  productSearchName,
} from "@/lib/product-seo";
import { discountPercent, formatMoney } from "@/lib/money";
import { COD_FEE, PREPAID_DISCOUNT_PERCENT, FLAT_SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import {
  displayTitle,
  isSplitProduct,
  productCategory,
} from "@/lib/product";
import {
  CUSTOM_TAG,
  getCustomProducts,
  getProduct,
  getProductHandles,
  getStandardProducts,
  getVariantQuantities,
} from "@/lib/shopify/products";
import { defaultVariant, hasSizeChoice, sizeOptions, type Product } from "@/lib/shopify/types";

function Breadcrumb({
  category,
  categoryHref,
  title,
}: {
  category: string | null;
  categoryHref: string | null;
  title: string;
}) {
  return (
    <>
      {/* On mobile the whole trail was hidden, so a shopper arriving from
          search or Instagram had no route into the range this poster belongs
          to — the one link most likely to produce a second product view. */}
      <Link
        href="/products"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-600 transition-colors hover:text-ink-900 lg:hidden"
      >
        <ArrowRightIcon className="size-4 shrink-0 rotate-180" />
        All posters
      </Link>

      <nav aria-label="Breadcrumb" className="mb-6 hidden lg:block">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-ink-500">
        <li>
          <Link href="/" className="transition-colors hover:text-ink-900">
            Home
          </Link>
        </li>
        <li aria-hidden className="text-ink-300">
          /
        </li>
        <li>
          <Link href="/products" className="transition-colors hover:text-ink-900">
            All posters
          </Link>
        </li>
        {category ? (
          <>
            <li aria-hidden className="text-ink-300">
              /
            </li>
            <li className="text-ink-700">
              {categoryHref ? (
                <Link href={categoryHref} className="transition-colors hover:text-ink-900">
                  {category}
                </Link>
              ) : (
                category
              )}
            </li>
          </>
        ) : null}
        <li aria-hidden className="text-ink-300">
          /
        </li>
        <li aria-current="page" className="truncate text-ink-900">
          {title}
        </li>
        </ol>
      </nav>
    </>
  );
}

const TRUST = [
  { icon: LeafIcon, text: "300gsm matte paper" },
  { icon: TruckIcon, text: `Dispatched within ${DISPATCH_DAYS} days` },
  { icon: ReturnIcon, text: `${REPLACEMENT_WINDOW_DAYS}-day replacement if damaged` },
];

type Params = { handle: string };

export async function generateStaticParams() {
  const handles = await getProductHandles();
  return handles.map((handle) => ({ handle }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { handle } = await params;
  const product = await getProduct(handle);

  if (!product) return { title: "Product not found" };

  const image = product.featuredImage;
  const title = productMetaTitle(product);
  const description = productMetaDescription(product);
  const url = absoluteUrl(`/products/${handle}`);

  return {
    title,
    description,
    alternates: { canonical: url },
    // Spread, not replaced: Next merges metadata shallowly, so an
    // `openGraph` with only `images` dropped the site name and locale.
    openGraph: {
      ...BASE_OPEN_GRAPH,
      title: `${title} | Litwalls`,
      description,
      url,
      ...(image
        ? {
            images: [
              {
                url: image.url,
                width: image.width,
                height: image.height,
                alt: image.altText ?? productSearchName(product),
              },
            ],
          }
        : {}),
    },
  };
}

/**
 * Posters actually related to this one.
 *
 * This previously asked for the first five standard products and dropped the
 * current handle — which meant every product page on the site cross-sold the
 * identical four posters, teaching anyone who viewed two pages that the shelf
 * was worth ignoring. It is the only cross-sell slot on the highest-intent
 * page there is.
 *
 * Relevance is taken in three passes, most specific first: the product's own
 * section tag (Marvel, Anime, F1 …), then its category label, then best
 * sellers as the backstop so the shelf is never empty. Custom prints stay
 * excluded throughout — they need an upload before they can be bought, so
 * offering one as a one-click "you might also like" sends the shopper down a
 * different path than the shelf implies.
 */
async function RelatedProducts({ product }: { product: Product }) {
  const seen = new Set([product.handle]);
  const related: Product[] = [];

  const add = (candidates: Product[]) => {
    for (const candidate of candidates) {
      if (related.length >= 4) return;
      if (seen.has(candidate.handle)) continue;
      seen.add(candidate.handle);
      related.push(candidate);
    }
  };

  // Shopify's search grammar ORs terms inside a parenthesised group, so one
  // request covers every tag this product carries rather than one per tag.
  const tags = product.tags.filter((tag) => tag !== CUSTOM_TAG).slice(0, 6);
  if (tags.length > 0) {
    const query = `(${tags.map((tag) => `tag:'${tag.replace(/'/g, "")}'`).join(" OR ")})`;
    add(await getStandardProducts({ first: 8, query }));
  }

  if (related.length < 4) {
    const category = productCategory(product);
    if (category) {
      add(await getStandardProducts({ first: 8, query: `title:${category}` }));
    }
  }

  if (related.length < 4) {
    add(await getStandardProducts({ first: 8, sortKey: "BEST_SELLING" }));
  }

  if (related.length === 0) return null;

  return (
    <ProductGridSection
      title="You might also like"
      subtitle="More prints in the same vein."
      href="/products"
      products={related}
    />
  );
}

export default async function ProductPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { handle } = await params;
  const product = await getProduct(handle);

  if (!product) notFound();

  const variant = defaultVariant(product);
  const price = variant?.price ?? product.priceRange.minVariantPrice;
  const compareAt =
    variant?.compareAtPrice ?? product.compareAtPriceRange.minVariantPrice;
  const percent = discountPercent(price, compareAt);
  const available = product.availableForSale && (variant?.availableForSale ?? false);
  const isCustom = product.tags.includes(CUSTOM_TAG);
  const fixedPrint = isCustom ? customProductConfig(product.handle)?.fixedPhotoPrint : undefined;
  const sizeIds = new Set(sizeOptions(product).map((size) => printSizeForOption(size)?.id));
  const guideSizes = PRINT_SIZES.filter((size) => sizeIds.has(size.id));
  const sizeGuide = guideSizes.length ? (
    <SizeGuideButton>
      <SizeGuide sizes={guideSizes} panels={isSplitProduct(product) ? 3 : 1} />
      <p className="mt-4 text-sm text-ink-600">
        Sizes in cm and inches, and where each one works:{" "}
        <Link href="/poster-sizes" className="font-medium text-brand-700 underline underline-offset-4">
          full size guide
        </Link>
      </p>
    </SizeGuideButton>
  ) : null;

  const category = productCategory(product);
  const heading = displayTitle(product);

  // Fetched separately from the product so a store without inventory-read
  // access still renders the page — see getVariantQuantityAvailable. One
  // request for every variant, since stock differs per size. Fetched alongside
  // the custom-print shelf shown below, which only a standard product needs.
  const [rawQuantities, customProducts, reviews] = await Promise.all([
    getVariantQuantities(product.variants.nodes.map((node) => node.id), product.handle),
    isCustom ? Promise.resolve<Product[]>([]) : getCustomProducts(4),
    getProductReviews(product.id),
  ]);

  // Shopify returns 0 for every variant when inventory isn't tracked (which is
  // the whole live catalogue right now). Treat a non-positive count as
  // "unknown", not "none" — otherwise the quantity stepper caps at one and
  // quietly breaks every buy-more-than-one bundle.
  const quantityBySize: Record<string, number | null> = {};
  for (const [id, qty] of Object.entries(rawQuantities)) {
    quantityBySize[id] = qty !== null && qty > 0 ? qty : null;
  }

  const maxQuantity = variant ? (quantityBySize[variant.id] ?? null) : null;

  const details: AccordionItem[] = [
    {
      question: "Shipping",
      answer: `Printing and dispatch take up to ${DISPATCH_DAYS} days. After that, metro cities receive it in about 3–4 working days, the rest of India in 4–7. Free over ₹${FREE_SHIPPING_THRESHOLD}, otherwise a flat ₹${FLAT_SHIPPING_FEE} anywhere in India. Cash on delivery adds ₹${COD_FEE}; paying online gets ${PREPAID_DISCOUNT_PERCENT}% off.`,
    },
    {
      question: "Returns",
      answer: `If it arrives damaged or blurred, send us ${DAMAGE_PROOF} within ${REPLACEMENT_WINDOW_DAYS} days and we'll ship a replacement free. You keep the original, there's no return shipping, and no arguing.`,
    },
  ];

  // The Shopify description leads the list and opens by default — it's the copy
  // the merchandiser wrote for this specific poster — but it's a closable row
  // like the rest, so a long description never forces a scroll past it.
  if (product.descriptionHtml) {
    details.unshift({
      question: "Description",
      defaultOpen: true,
      content: (
        <div
          className="text-sm/6 text-ink-600 [&>*:first-child]:mt-0 [&_a]:text-brand-600 [&_a]:underline [&_a]:underline-offset-2 [&_h3]:mt-6 [&_h3]:font-display [&_h3]:text-lg [&_h3]:text-ink-950 [&_h4]:mt-5 [&_h4]:font-medium [&_h4]:text-ink-900 [&_h5]:mt-5 [&_h5]:font-medium [&_h5]:text-ink-900 [&_img]:my-4 [&_img]:max-h-104 [&_img]:w-auto [&_img]:max-w-full [&_img]:rounded-card [&_li]:mt-1 [&_p]:mt-3 [&_strong]:font-semibold [&_strong]:text-ink-900 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
        />
      ),
    });
  }

  // Feeds Google's product rich results — price and availability show up in
  // the SERP, which qualifies the click before it costs anything.
  //
  // `aggregateRating` is included ONLY when Judge.me returned real reviews for
  // this product, and it reports exactly the figures rendered on the page.
  // Marking up a rating the page doesn't show, or one that doesn't exist, is
  // what earns a manual action — the guard, not the omission, was always the
  // point.
  const productUrl = absoluteUrl(`/products/${product.handle}`);
  const collectionLink = primaryCollection(product);
  const categoryHref = collectionLink ? `/collections/${collectionLink.handle}` : null;
  const seller = { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Litwalls" };
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productSearchName(product),
    description: product.description,
    url: productUrl,
    image: product.images.nodes.map((image) => image.url),
    sku: variant?.id ?? product.id,
    brand: { "@type": "Brand", name: product.vendor || "Litwalls" },
    ...(category ? { category } : {}),
    ...(isCustom ? {} : { material: "300gsm matte paper" }),
    ...(reviews.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: reviews.average.toFixed(1),
            ratingCount: reviews.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    // AggregateOffer once sizes are priced differently. A single Offer would
    // advertise the A5 price for a listing whose A3 costs three times as much,
    // and Google flags a mismatch between marked-up and displayed price.
    offers: hasSizeChoice(product)
      ? {
          "@type": "AggregateOffer",
          url: productUrl,
          seller,
          itemCondition: "https://schema.org/NewCondition",
          shippingDetails: offerShippingDetails(
            Number(product.priceRange.minVariantPrice.amount),
          ),
          priceCurrency: product.priceRange.minVariantPrice.currencyCode,
          lowPrice: product.priceRange.minVariantPrice.amount,
          highPrice: product.priceRange.maxVariantPrice.amount,
          offerCount: product.variants.nodes.length,
          availability: available
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        }
      : {
          "@type": "Offer",
          url: productUrl,
          seller,
          itemCondition: "https://schema.org/NewCondition",
          shippingDetails: offerShippingDetails(Number(price.amount)),
          price: price.amount,
          priceCurrency: price.currencyCode,
          availability: available
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        },
  };

  // Gives Google the hierarchy the visual breadcrumb shows, so a search result
  // can render "Litwalls › Marvel Posters › Iron Man" instead of a bare URL.
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      {
        "@type": "ListItem",
        position: 2,
        name: "All posters",
        item: absoluteUrl("/products"),
      },
      // Google wants a URL on every crumb but the last, so the category is
      // only included when it resolves to a real collection page.
      ...(category && categoryHref
        ? [{ "@type": "ListItem", position: 3, name: category, item: absoluteUrl(categoryHref) }]
        : []),
      {
        "@type": "ListItem",
        position: category && categoryHref ? 4 : 3,
        name: heading,
        item: productUrl,
      },
    ],
  };

  const purchasePanel = "min-w-0 self-start space-y-4 rounded-card border border-ink-200 bg-white p-3.5 sm:p-5 md:p-4 lg:p-5 xl:p-6";
  const productIntro = (
    <header>
      {category ? (
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-600 uppercase">
          {category}
        </p>
      ) : null}

      <h1 className="mt-2 font-display text-[clamp(1.875rem,3.4vw,2.75rem)] leading-none text-balance text-ink-950">
        {heading}
      </h1>

      {/* Real reviews only. With none, nothing renders here at all —
          a "0 reviews" line advertises the absence. */}
      {reviews.count > 0 ? (
        <a
          href="#reviews"
          className="mt-3 inline-flex items-center gap-2 transition-opacity hover:opacity-80"
        >
          <Rating rating={reviews.average} reviewCount={reviews.count} />
          <span className="text-sm text-ink-500 underline decoration-ink-300 underline-offset-4">
            Read reviews
          </span>
        </a>
      ) : null}
    </header>
  );

  return (
    <>
      <ProductViewTracker product={product} variant={variant} />

      <JsonLd data={productSchema} />
      <JsonLd data={breadcrumbSchema} />

      <Container className="max-w-2xl pt-6 pb-10 md:max-w-[82.5rem] lg:pt-8 lg:pb-12 2xl:px-8 3xl:max-w-[82.5rem] 3xl:px-8">
        <Breadcrumb category={category} categoryHref={categoryHref} title={heading} />

        {/* `grid-cols-1` is not redundant. Without it the single mobile
            column is an implicit `auto` track, which grows to fit the
            gallery's thumbnail strip at full width — so the whole page was
            ~80px wider than a phone screen and scrolled sideways. An explicit
            column is `minmax(0, 1fr)` and lets the strip scroll instead. */}
        <div className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2 lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] lg:gap-8 xl:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] xl:gap-12">
          <div className="-mx-2 min-w-0 sm:mx-0">
            <Gallery
              images={product.images.nodes}
              title={product.title}
              compactThumbnails={isCustom}
              imageSizes="(min-width: 1320px) 665px, (min-width: 768px) 51vw, (min-width: 672px) 624px, (min-width: 640px) calc(100vw - 48px), calc(100vw - 16px)"
              squareFrame
              badge={
                !available ? (
                  <Badge tone="neutral">Sold out</Badge>
                ) : percent > 0 ? (
                  <Badge tone="sale">{percent}% off</Badge>
                ) : undefined
              }
            />
          </div>

          <div className="min-w-0 md:max-xl:contents">
            {isCustom ? (
              <section className={purchasePanel}>
                {productIntro}
                <div>
                  <p className="text-3xl font-semibold text-ink-950">
                    From {formatMoney(product.priceRange.minVariantPrice)}
                  </p>
                  {sizeGuide}
                  {fixedPrint ? (
                    <p className="mt-2 text-sm text-ink-700">
                      <span className="font-semibold text-ink-950">Print size</span>{" "}
                      {fixedPrint.label} ({fixedPrint.widthMm} × {fixedPrint.heightMm} mm)
                    </p>
                  ) : null}
                </div>
                <ButtonLink href={`/custom/${product.handle}`} size="md" className="w-full sm:h-12">
                  Upload your image
                </ButtonLink>
                <p className="text-sm text-ink-500">
                  {fixedPrint
                    ? "Crop and preview your artwork before you order."
                    : "Pick your size, then crop and preview your artwork before you order."}
                </p>
              </section>
            ) : (
              <AddToCart
                product={product}
                variant={variant}
                available={available}
                maxQuantity={maxQuantity}
                quantityBySize={quantityBySize}
                sizeGuide={sizeGuide}
                className={purchasePanel}
              >
                {productIntro}
              </AddToCart>
            )}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 border-t border-ink-200 pt-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6 lg:mt-10 lg:gap-10 lg:pt-8 xl:gap-12">
          <section aria-labelledby="product-delivery-title" className="reveal min-w-0 space-y-3">
            <h2 id="product-delivery-title" className="font-display text-2xl text-ink-950">
              Delivery &amp; payment
            </h2>
            <div className="overflow-hidden rounded-card border border-ink-200 bg-white">
              <DeliveryEstimate className="rounded-none px-3 py-3 sm:px-4" />
              <PincodeCheck className="rounded-none border-x-0 border-t border-b-0 border-ink-100 px-3 py-3 sm:px-4" />
            </div>
            <PaymentMarks />
            {!isCustom ? <CustomCtaCard /> : null}
          </section>

          <section aria-labelledby="product-details-title" className="reveal min-w-0 space-y-3">
            <h2 id="product-details-title" className="font-display text-2xl text-ink-950">
              Product details
            </h2>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 pb-1">
              {TRUST.map((item) => (
                <li key={item.text} className="flex items-center gap-2 text-xs font-medium text-ink-700">
                  <item.icon aria-hidden="true" className="size-4 shrink-0 text-brand-500" />
                  {item.text}
                </li>
              ))}
            </ul>
            <Accordion items={details} />
          </section>
        </div>
      </Container>

      {reviewsConfigured() ? (
        <ProductReviews summary={reviews} handle={product.handle} />
      ) : null}

      <Suspense fallback={null}>
        <RelatedProducts product={product} />
      </Suspense>

      {!isCustom ? <CustomPrints products={customProducts} /> : null}

      {/* Clears the sticky mobile buy bar, which would otherwise sit on top of
          the last row of related products. */}
      <div aria-hidden className="h-20 sm:hidden" />
    </>
  );
}
