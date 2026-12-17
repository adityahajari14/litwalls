import "server-only";

import { collectionSeo } from "@/lib/collection-seo";
import {
  BULK_MIN_QUANTITY,
  DAMAGE_PROOF,
  DISPATCH_DAYS,
  INSTAGRAM_URL,
  REPLACEMENT_WINDOW_DAYS,
  SUPPORT_EMAIL,
  SUPPORT_HOURS,
  SUPPORT_PHONE_DISPLAY,
} from "@/lib/company";
import { orderCollectionCards } from "@/lib/collection-covers";
import { formatMoney } from "@/lib/money";
import {
  bundleFreeCount,
  COD_FEE,
  FIRST_ORDER_CODE,
  FIRST_ORDER_DISCOUNT,
  FIRST_ORDER_MINIMUM,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  PREPAID_DISCOUNT_PERCENT,
  SINGLE_BUNDLES,
  SPLIT_BUNDLES,
} from "@/lib/offers";
import { ENTRY_PRICE, PRICE_GROUPS } from "@/lib/pricing";
import { isCustomProduct, productCategory } from "@/lib/product";
import { productSearchName } from "@/lib/product-seo";
import { firstSentence } from "@/lib/seo";
import { getAllCollections, getProductPage } from "@/lib/shopify/products";
import { SPLIT_PATH } from "@/lib/split-seo";
import type { Product } from "@/lib/shopify/types";
import { absoluteUrl } from "@/lib/site";

/**
 * /llms.txt — the site summarised for AI assistants (llmstxt.org format).
 *
 * When someone asks ChatGPT, Claude, Perplexity or Gemini "where can I buy
 * F1 posters in India", the answer is assembled from pages the engine has read.
 * This gives it the facts in one plain-text place: what we sell, prices, sizes,
 * delivery, policies and where each range lives. Every figure is imported from
 * the same constants the site renders, so it cannot disagree with the pages.
 */

function priceLines(): string[] {
  return PRICE_GROUPS.map((group) => {
    const tiers = group.tiers
      .map((tier) => `${tier.label} (${tier.dimensions}) ₹${tier.price}`)
      .join(", ");
    return `- ${group.title}${group.customOnly ? " (custom photo only)" : ""}: ${tiers}.`;
  });
}

function offerLines(): string[] {
  const single = SINGLE_BUNDLES.map(
    (bundle) => `buy ${bundle.pay} get ${bundleFreeCount(bundle)} free`,
  ).join(", ");
  const split = SPLIT_BUNDLES.map(
    (bundle) => `buy ${bundle.pay} get ${bundleFreeCount(bundle)} free`,
  ).join(", ");
  return [
    `- Single posters, mix and match any design: ${single}.`,
    ...(split ? [`- Split-in-3 poster sets: ${split}.`] : []),
    `- ₹${FIRST_ORDER_DISCOUNT} off orders over ₹${FIRST_ORDER_MINIMUM} with code ${FIRST_ORDER_CODE} at checkout.`,
  ];
}

async function collectionLines(): Promise<string[]> {
  const collections = orderCollectionCards(await getAllCollections());
  return collections.map((collection) => {
    const seo = collectionSeo(collection);
    const count = collection.productCount > 0 ? ` (${collection.productCount} designs)` : "";
    const about = seo.intro ? `: ${firstSentence(seo.intro)}` : "";
    return `- [${seo.heading}](${absoluteUrl(`/collections/${collection.handle}`)})${count}${about}`;
  });
}

function header(): string[] {
  return [
    "# Litwalls",
    "",
    `> Litwalls (${absoluteUrl("/").replace(/\/$/, "")}) is an Indian online poster store. It prints wall posters, three-panel split posters and custom photo prints in-house on 300gsm matte paper, from ₹${ENTRY_PRICE}, and delivers anywhere in India.`,
    "",
    "Litwalls sells wall posters of anime, Formula 1, cars, Marvel and DC superheroes, movies and TV shows, music artists, video games, aesthetic and motivational themes, and Harry Potter. Customers can also upload their own photo to print as a poster, a split poster, retro prints or mini pocket prints. Prices are in Indian rupees.",
    "",
    "## Products and prices",
    "",
    ...priceLines(),
    "- Paper: 300gsm matte. Posters ship unframed and rolled in a tube.",
    "",
    "## Offers",
    "",
    ...offerLines(),
    "",
    "## Delivery and payment",
    "",
    `- Free delivery on orders over ₹${FREE_SHIPPING_THRESHOLD}; a flat ₹${FLAT_SHIPPING_FEE} below that, anywhere in India.`,
    `- Printed to order and dispatched within ${DISPATCH_DAYS} days. Transit after dispatch: about 3–4 working days to metro cities, 4–7 elsewhere.`,
    `- Pay by UPI or card (${PREPAID_DISCOUNT_PERCENT}% off for paying online), or cash on delivery (₹${COD_FEE} fee).`,
    "",
    "## Returns and replacements",
    "",
    `- A print that arrives damaged, misprinted or blurred is replaced free: send ${DAMAGE_PROOF} within ${REPLACEMENT_WINDOW_DAYS} days of delivery. No need to return the original.`,
    "- Posters are printed to order, so change-of-mind returns are not accepted. Orders not yet printed can be cancelled for a full refund.",
    "",
    "## Contact",
    "",
    `- Email: ${SUPPORT_EMAIL}`,
    `- Phone and WhatsApp: ${SUPPORT_PHONE_DISPLAY} (${SUPPORT_HOURS})`,
    `- Instagram: ${INSTAGRAM_URL}`,
    `- Bulk and corporate orders from ${BULK_MIN_QUANTITY} posters: ${absoluteUrl("/bulk")}`,
    "",
  ];
}

function pageLines(): string[] {
  return [
    "## Pages",
    "",
    `- [All posters](${absoluteUrl("/products")}): the full catalogue, filterable by collection and format`,
    `- [Split posters](${absoluteUrl(SPLIT_PATH)}): 3-piece poster sets, one image across three panels`,
    `- [Poster size guide](${absoluteUrl("/poster-sizes")}): A5, A4, A3 and 13×19 compared in mm, cm and inches`,
    `- [Custom posters and photo prints](${absoluteUrl("/custom")}): upload your own photo`,
    `- [Bulk orders](${absoluteUrl("/bulk")}): quotes for ${BULK_MIN_QUANTITY}+ posters`,
    `- [FAQ](${absoluteUrl("/#faq")}): paper, sizes, delivery, offers and replacements`,
    `- [Shipping policy](${absoluteUrl("/shipping")})`,
    `- [Returns and refunds](${absoluteUrl("/returns")})`,
    `- [About Litwalls](${absoluteUrl("/about")})`,
    `- [Contact](${absoluteUrl("/contact")})`,
    "",
  ];
}

export async function buildLlmsTxt(): Promise<string> {
  return [
    ...header(),
    "## Collections",
    "",
    ...(await collectionLines()),
    "",
    ...pageLines(),
    "## Optional",
    "",
    `- [Full product list](${absoluteUrl("/llms-full.txt")}): every poster with its link and starting price`,
    "",
  ].join("\n");
}

async function allProducts(): Promise<Product[]> {
  const products: Product[] = [];
  let after: string | null = null;
  do {
    const page = await getProductPage({ first: 250, sortKey: "BEST_SELLING", after });
    products.push(...page.products);
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);
  return products;
}

/** /llms-full.txt — the summary plus every product, best sellers first. */
export async function buildLlmsFullTxt(): Promise<string> {
  const products = await allProducts();
  const lines = products.map((product) => {
    const category = isCustomProduct(product) ? "Custom" : productCategory(product);
    const price = formatMoney(product.priceRange.minVariantPrice);
    return `- [${productSearchName(product)}](${absoluteUrl(`/products/${product.handle}`)})${category ? ` — ${category}` : ""} — from ${price}${product.availableForSale ? "" : " (sold out)"}`;
  });

  return [
    ...header(),
    "## Collections",
    "",
    ...(await collectionLines()),
    "",
    ...pageLines(),
    `## All products (${products.length})`,
    "",
    ...lines,
    "",
  ].join("\n");
}
