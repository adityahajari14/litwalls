import { formatMoney } from "@/lib/money";
import { displayTitle, isCustomProduct, productCategory } from "@/lib/product";
import { describeFrom, firstSentence, sentences } from "@/lib/seo";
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
 * The product's own copy up to the "Things to know before you buy" block that
 * Shopify descriptions end with. That block is policy text, not a pitch.
 */
export function productPitch(product: Product): string {
  return product.description.split(/Things to know before you buy/i)[0].trim();
}

/**
 * A meta description made of whole sentences, so it never trails off mid-thought
 * and carries the facts that win the click: price, paper, sizes, delivery.
 *
 * The product's own opening sentence leads when it fits alongside those facts.
 * When it doesn't, the facts stand alone (the page title already names the
 * poster) and the size list is the first thing dropped to make room.
 */
export function productMetaDescription(product: Product): string {
  const sizes = sizeOptions(product);
  const from = formatMoney(product.priceRange.minVariantPrice);
  const sizeText = sizes.length > 1 ? ` in ${sizes.join(", ")}` : "";
  const delivery = `Free delivery over ₹${FREE_SHIPPING_THRESHOLD}, COD available.`;
  const facts = `From ${from} on 300gsm matte paper${sizeText}. ${delivery}`;

  if (isCustomProduct(product)) {
    // Whole sentences of the product's own copy, as many as fit.
    return describeFrom(
      sentences(productPitch(product)).length
        ? sentences(productPitch(product))
        : [facts],
    );
  }

  const name = `${productSearchName(product)}.`;
  const opening = firstSentence(productPitch(product));
  const shortFacts = `From ${from} on 300gsm matte paper. ${delivery}`;

  const candidates = [
    ...(opening ? [`${opening} ${facts}`] : []),
    `${name} ${facts}`,
    `${name} ${shortFacts}`,
  ];

  return (
    candidates.find((candidate) => candidate.length <= 160) ??
    describeFrom([name, shortFacts, delivery])
  );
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
