import "server-only";

import { FLAT_SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { displayTitle, isCustomProduct, productCategory } from "@/lib/product";
import { productPitch, productSearchName } from "@/lib/product-seo";
import { getProductPage } from "@/lib/shopify/products";
import { defaultVariant, type Product } from "@/lib/shopify/types";
import { absoluteUrl, SITE_URL } from "@/lib/site";

/**
 * The Google Merchant Center product feed (RSS 2.0 with the `g:` namespace).
 *
 * Why a feed rather than Shopify's Google & YouTube channel: that channel
 * builds product links from Shopify's primary domain (orders.litwalls.in, a
 * password-protected storefront), so Google would reject every product. This
 * feed lists the real www links instead, straight from the same catalogue the
 * site renders.
 *
 * Every figure matches what the product page shows, because Google disapproves
 * a product whose feed price differs from its landing page:
 * - one item per poster, priced at the default (cheapest) size, which is the
 *   variant the page opens on;
 * - `sale_price` only when the page shows a real compare-at price;
 * - custom-upload products are left out: they are not buyable without
 *   artwork, and their price is a starting price.
 */

/** Google's taxonomy id for "Posters, Prints, & Visual Artwork". */
const GOOGLE_PRODUCT_CATEGORY = "500044";

const MAX_TITLE = 150;
const MAX_DESCRIPTION = 5000;
const MAX_EXTRA_IMAGES = 10;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // XML 1.0 forbids most control characters; they come from pasted copy.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

function money(amount: string | number, currency: string): string {
  return `${Number(amount).toFixed(2)} ${currency}`;
}

/** `gid://shopify/Product/123` → `123`: stable for the product's lifetime. */
function numericId(gid: string): string {
  return gid.split("/").pop() ?? gid;
}

function tag(name: string, value: string | undefined | null): string {
  return value ? `      <g:${name}>${escapeXml(value)}</g:${name}>\n` : "";
}

function itemXml(product: Product): string | null {
  const variant = defaultVariant(product);
  if (!variant) return null;

  const price = variant.price;
  const compareAt = variant.compareAtPrice;
  const onSale = compareAt && Number(compareAt.amount) > Number(price.amount);
  const image = product.featuredImage?.url ?? product.images.nodes[0]?.url;
  // A listing without a picture is rejected outright, so don't send it.
  if (!image) return null;

  const url = absoluteUrl(`/products/${product.handle}`);
  const available = product.availableForSale && variant.availableForSale;
  const category = productCategory(product);
  const extraImages = product.images.nodes
    .map((node) => node.url)
    .filter((src) => src !== image)
    .slice(0, MAX_EXTRA_IMAGES);

  const description =
    productPitch(product) || `${displayTitle(product)}, a 300gsm matte poster from Litwalls.`;

  // The same rule the site states: flat fee under the threshold, free above.
  const shippingFee =
    Number(price.amount) >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;

  return [
    "    <item>\n",
    tag("id", numericId(product.id)),
    tag("title", clip(productSearchName(product), MAX_TITLE)),
    tag("description", clip(description, MAX_DESCRIPTION)),
    tag("link", url),
    tag("image_link", image),
    ...extraImages.map((src) => tag("additional_image_link", src)),
    tag("availability", available ? "in_stock" : "out_of_stock"),
    tag("price", money(onSale ? compareAt.amount : price.amount, price.currencyCode)),
    onSale ? tag("sale_price", money(price.amount, price.currencyCode)) : "",
    tag("condition", "new"),
    tag("brand", product.vendor || "Litwalls"),
    tag("identifier_exists", "no"),
    tag("google_product_category", GOOGLE_PRODUCT_CATEGORY),
    tag("product_type", category ? `Posters > ${category}` : "Posters"),
    tag("material", "300gsm matte paper"),
    "      <g:shipping>\n",
    "        <g:country>IN</g:country>\n",
    "        <g:service>Standard</g:service>\n",
    `        <g:price>${money(shippingFee, price.currencyCode)}</g:price>\n`,
    "      </g:shipping>\n",
    "    </item>\n",
  ].join("");
}

/** Every sellable poster, paging until the catalogue ends. */
async function allProducts(): Promise<Product[]> {
  const products: Product[] = [];
  let after: string | null = null;

  do {
    const page = await getProductPage({ first: 250, after });
    products.push(...page.products);
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);

  return products;
}

export async function buildMerchantFeed(): Promise<string> {
  const items = (await allProducts())
    .filter((product) => !isCustomProduct(product))
    .map(itemXml)
    .filter((xml): xml is string => xml !== null);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n',
    "  <channel>\n",
    "    <title>Litwalls</title>\n",
    `    <link>${escapeXml(SITE_URL)}</link>\n`,
    "    <description>Posters printed to order on 300gsm matte paper.</description>\n",
    ...items,
    "  </channel>\n",
    "</rss>\n",
  ].join("");
}
