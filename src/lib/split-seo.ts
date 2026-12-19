import { bundleFreeCount, FREE_SHIPPING_THRESHOLD, SPLIT_BUNDLES } from "@/lib/offers";
import { groupFromPrice, priceGroup } from "@/lib/pricing";
import { describeFrom } from "@/lib/seo";

/**
 * Search copy for the split-poster view, /products?format=split.
 *
 * It is the page people mean by "split posters" or "3 piece poster set", and
 * the header's Split Posters menu already points there, so it gets its own
 * canonical instead of folding into /products. Prices and offers come from
 * the same constants the cart uses.
 */
export const SPLIT_PATH = "/products?format=split";

const group = priceGroup("split");
const sizes = group?.tiers.map((tier) => tier.label.replaceAll('"', "″")) ?? [];
const from = group ? groupFromPrice(group) : null;
const offers = SPLIT_BUNDLES.map(
  (bundle) => `buy ${bundle.pay}, get ${bundleFreeCount(bundle)} free`,
).join(" or ");

const sizeList =
  sizes.length > 1 ? `${sizes.slice(0, -1).join(", ")} or ${sizes.at(-1)}` : sizes[0] ?? "";

export const SPLIT_SEO = {
  heading: "Split posters",
  title: "Split Posters – 3-Piece Poster Sets Online in India",
  description: describeFrom([
    "3-piece split posters: one image across three panels for a wide wall.",
    `Cars, anime, F1, Marvel & more on 300gsm matte${from ? `, from ₹${from} a set` : ""}.`,
    `Free delivery over ₹${FREE_SHIPPING_THRESHOLD}.`,
  ]),
  /** Under the heading, in place of the All posters line. */
  lead: "One image split across three panels, for a wall a single poster can't fill.",
  intro: [
    `A split poster is a 3-piece poster set: one image printed across three panels that hang side by side, so it covers far more wall than a single print. Each set comes in ${sizeList} panels on 300gsm matte paper${from ? `, from ₹${from} a set` : ""}.`,
    "Panels are trimmed by hand and sold without a border, so a panel's size can vary slightly. Leave a small, even gap between them when you hang the set.",
    offers ? `Split sets have their own offer: ${offers}.` : "",
  ]
    .filter(Boolean)
    .join(" "),
};
