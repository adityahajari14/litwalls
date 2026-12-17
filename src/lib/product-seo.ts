import { formatMoney } from "@/lib/money";
import { displayTitle, isCustomProduct, productCategory } from "@/lib/product";
import { firstSentence, truncateText } from "@/lib/seo";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { sizeOptions, type Product } from "@/lib/shopify/types";

/**
 * The product's name as people search for it: "Spider Man #07 Poster".
 *
 * Shopify titles read "Spider Man #07 | Marvel Posters", and the trimmed
 * display title drops the one word every query contains. Names that already
 * say what they are (Custom Poster, Retro Prints) are left alone.
 */
export function productSearchName(product: Product): string {
  const heading = displayTitle(product);
  if (isCustomProduct(product) || /\b(posters?|prints?)\b/i.test(heading)) {
    return heading;
  }
  return `${heading} Poster`;
}

/** `<title>`, before the "| Litwalls" template: "Spider Man #07 Poster | Marvel Posters". */
export function productMetaTitle(product: Product): string {
  const name = productSearchName(product);
  const category = productCategory(product);
  return category && !name.toLowerCase().includes(category.toLowerCase())
    ? `${name} | ${category}`
    : name;
}

/**
 * A meta description that ends on a whole word and carries the facts that
 * win the click: price, paper, sizes, delivery.
 *
 * The product's own opening sentence leads when it is short enough to leave
 * room for those facts; otherwise the facts lead and the sentence is dropped.
 */
export function productMetaDescription(product: Product): string {
  const sizes = sizeOptions(product);
  const from = formatMoney(product.priceRange.minVariantPrice);
  const sizeText = sizes.length > 1 ? ` in ${sizes.join(", ")}` : "";
  const facts = `From ${from} on 300gsm matte paper${sizeText}. Free delivery over ₹${FREE_SHIPPING_THRESHOLD}, COD available.`;

  if (isCustomProduct(product)) {
    return truncateText(product.description || facts);
  }

  const opening = firstSentence(product.description);
  if (opening && opening.length + facts.length + 1 <= 160) {
    return `${opening} ${facts}`;
  }

  return truncateText(`${productSearchName(product)}. ${facts} ${opening}`);
}

/**
 * The collection a product's breadcrumb points to.
 *
 * Matches the category label ("Marvel Posters") to a collection title
 * ("Marvel") first, because a poster can sit in several collections and the
 * trail should name the one the page says it belongs to.
 */
export function primaryCollection(
  product: Product,
): { handle: string; title: string } | null {
  const nodes = (product.collections?.nodes ?? []).filter(
    (node) => node.handle !== "frontpage" && node.handle !== "all",
  );
  if (nodes.length === 0) return null;

  const category = productCategory(product)?.toLowerCase().replace(/\s*posters?$/, "");
  if (category) {
    const match = nodes.find((node) => {
      const title = node.title.toLowerCase().replace(/\s*posters?$/, "");
      return title === category || category.startsWith(title) || title.startsWith(category);
    });
    if (match) return match;
  }

  if (!isCustomProduct(product)) {
    const standard = nodes.find((node) => node.handle !== "custom-prints");
    if (standard) return standard;
  }

  return nodes[0];
}
