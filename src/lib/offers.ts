/**
 * Live offers. Every offer here is a promise the business has to honour at
 * its own cost, so each carries the discount code that must exist in Shopify
 * Admin. An offer advertised on the home page with no matching Shopify
 * discount is worse than no offer: the customer reaches checkout, the code
 * fails, and the order is abandoned at the last step.
 *
 * Two separate bundle ladders, because they apply to different products:
 * SINGLE_BUNDLES discounts single posters, SPLIT_BUNDLES discounts
 * split-in-3 sets. A split "set" is one 3-panel poster, priced and sold as
 * one unit — "buy 3, get 4 free" means 7 sets (21 panels total), not 7 panels.
 */

import { bundleLadderFor } from "@/lib/bundle-ladder.mjs";
import { CUSTOM_ART_ATTRIBUTE, CUSTOM_CROP_ATTRIBUTE } from "@/lib/custom-poster";
import { ENTRY_PRICE } from "@/lib/pricing";
import type { Attribute, Cart, CartLine } from "@/lib/shopify/types";

/**
 * Must match the "Free shipping" rate's minimum in Shopify's Settings →
 * Shipping, and Razorpay → Magic Checkout → Shipping Setup (free slab from
 * ₹349, evaluated on the discounted cart value).
 */
export const FREE_SHIPPING_THRESHOLD = 349;

/**
 * Flat rate below the threshold. Must match Shopify's shipping profile and the
 * ₹80 slab (₹0 to under ₹349) in Razorpay's Shipping Setup.
 */
export const FLAT_SHIPPING_FEE = 80;

/**
 * Added to cash on delivery orders. Must match what actually charges it:
 * Razorpay → Magic Checkout → Cash On Delivery → Advanced COD Workflows (the
 * "COD fee Rs 49" rule).
 */
export const COD_FEE = 49;

/**
 * Taken off orders paid online. Must match Razorpay's prepaid offer (Offers,
 * 5% on Magic Checkout). Shopify's fallback checkout applies neither the COD
 * fee nor this.
 */
export const PREPAID_DISCOUNT_PERCENT = 5;

export type Bundle = {
  pay: number;
  total: number;
  code: string;
};

/**
 * Buy-X-get-Y on single posters — catalogue and custom alike.
 *
 * Codes are named BUY{pay}GET{free}FREE — not BUY{pay}FOR{total}, which was
 * the original naming and reads backwards. "LIT4FOR7" sounds like paying for
 * 7 to get 4, the opposite of the deal; a code should be legible on its own,
 * before anyone reads what it does.
 */
export const SINGLE_BUNDLES: Bundle[] = [
  { pay: 4, total: 7, code: "BUY4GET3FREE" },
  { pay: 5, total: 10, code: "BUY5GET5FREE" },
  { pay: 6, total: 18, code: "BUY6GET12FREE" },
  { pay: 10, total: 36, code: "BUY10GET26FREE" },
];

/**
 * Buy-X-get-Y on split-in-3 sets. A "set" is one 3-panel split poster, sold
 * and priced as a single unit — this ladder counts sets, not panels.
 */
export const SPLIT_BUNDLES: Bundle[] = [
  { pay: 2, total: 4, code: "SPLITBUY2GET2FREE" },
  { pay: 3, total: 7, code: "SPLITBUY3GET4FREE" },
];

/**
 * Codes that used to be advertised and are now switched off. They stay listed
 * here, not in a ladder, so a cart that still carries one from an earlier visit
 * has it stripped instead of treating it as a code the customer typed
 * themselves. Deactivate them in Shopify Admin too.
 */
const RETIRED_BUNDLE_CODES = [
  // Buy 2 sets get 1 free ran 2026-11-17 to 2026-11-25, then the original
  // split ladder came back.
  "SPLITBUY2GET1FREE",
  // Buy 1 set get 2 free, replaced by buy 2 get 2 free on 2026-12-16.
  "SPLITBUY1GET2FREE",
  // Buy 2 sets get 6 free, replaced by buy 3 get 4 free on 2026-12-16.
  "SPLITBUY2GET6FREE",
];

/**
 * How many bundles one order can have. Change this one line to switch:
 *
 * - "per-type": one single poster bundle plus one split set bundle.
 * - "per-order": one bundle, whichever saves the customer more.
 *
 * Never more than one of the same type: Shopify would stack them (26 posters
 * earned buy 6 get 12 AND buy 4 get 3), but Razorpay applies only one, so
 * checkout charged more than the cart showed (found 2026-12-25).
 */
export const BUNDLE_LIMIT = "per-type" as "per-type" | "per-order";

/** The same rule in words, wherever the offers are explained. */
export const BUNDLE_LIMIT_NOTE =
  BUNDLE_LIMIT === "per-type"
    ? "One single poster bundle and one split set bundle per order."
    : "One bundle discount per order.";

/** Backward-compatible alias — existing components read BUNDLES for the
 *  single-poster ladder. */
export const BUNDLES = SINGLE_BUNDLES;

/**
 * How many come free in a bundle — "buy 4, get 3 free" rather than "buy 4,
 * get 7". The first phrasing states the deal in terms of what changes for the
 * customer (their cost stays the same, more shows up); the second makes them
 * do the subtraction themselves to see the offer at all. One helper here so
 * every consumer phrases it the same way.
 */
export function bundleFreeCount(bundle: Bundle): number {
  return bundle.total - bundle.pay;
}

/**
 * The gift-with-purchase: a pack of 5 photo prints.
 *
 * A pack costs little to produce, puts the custom-print range in the
 * customer's hands, and the customer who has held one is the one who orders a
 * pack next time. Its own milestone, well past a typical single-poster order,
 * so reaching it means the customer built a real basket.
 *
 * It stacks with the bundle discounts. The threshold is measured on what the
 * cart charges, after bundle discounts.
 */
export const GIFT_THRESHOLD = 798;

/** One line describing the gift as a whole, for copy that doesn't need to
 *  single out either option. */
export const GIFT_DESCRIPTION = "5 mini pocket prints or retro prints";

/** Prints in a pack. The customer adds one photo for each, all of them. */
export const GIFT_PHOTOS = 5;

/**
 * What the browser sees in place of the gift's discount code. The code itself
 * is server-only (GIFT_CODE in lib/gift-code.ts, which explains why).
 */
export const GIFT_DISCOUNT_ALIAS = "free-gift";

export type GiftOption = {
  /** Stable key stored in the preference cookie, never shown. */
  id: "mini" | "retro";
  label: string;
  /** The real custom-print product. */
  handle: string;
  /** Which of its variants is the gift: the pack of 5. */
  selections: Record<string, string>;
};

export const GIFT_OPTIONS: GiftOption[] = [
  {
    id: "mini",
    label: "Mini pocket prints",
    handle: "mini-pocket-prints-pack-of-5",
    selections: { Quantity: "Set of 5" },
  },
  {
    id: "retro",
    label: "Retro prints",
    handle: "retro-prints",
    selections: { Size: '3.5" × 4.2"', Quantity: "Set of 5" },
  },
];

export const DEFAULT_GIFT_OPTION: GiftOption["id"] = "mini";

/**
 * Which pack the customer picked. Not httpOnly: the cart drawer reads it to
 * highlight the current choice without a round trip.
 */
export const GIFT_CHOICE_COOKIE = "litwalls_gift_choice";

/** Set when the customer removes the gift, so the cart doesn't put it back. */
export const GIFT_DECLINED_COOKIE = "litwalls_gift_declined";

/** Marks a cart line as the gift, and travels onto the order. */
export const GIFT_ATTRIBUTE = "_gift";

export function isGiftLine(line: CartLine): boolean {
  return line.attributes.some((attribute) => attribute.key === GIFT_ATTRIBUTE);
}

export function giftOptionForLine(line: CartLine): GiftOption | null {
  return (
    GIFT_OPTIONS.find(
      (option) => option.handle === line.merchandise.product.handle,
    ) ?? null
  );
}

/** "Artwork 3" → 2; "Artwork" → 0. Null for any other key. */
function photoIndex(key: string, name: string): number | null {
  if (key === name) return 0;
  const match = key.match(/ (\d+)$/);
  return match && key === `${name} ${match[1]}` ? Number(match[1]) - 1 : null;
}

export type SavedGiftPhoto = { url: string; crop?: string };

/**
 * The photos attached to a line, in print order: "Artwork", "Artwork 2" …,
 * each with its "Crop n" note if the crop could not be baked into the file.
 */
export function giftPhotos(line: {
  attributes: { key: string; value: string | null }[];
}): SavedGiftPhoto[] {
  const photos: SavedGiftPhoto[] = [];
  const crops = new Map<number, string>();

  for (const { key, value } of line.attributes) {
    const art = photoIndex(key, CUSTOM_ART_ATTRIBUTE);
    if (art !== null && value) photos[art] = { url: value };
    const crop = photoIndex(key, CUSTOM_CROP_ATTRIBUTE);
    if (crop !== null && value) crops.set(crop, value);
  }

  return photos.flatMap((photo, index) =>
    photo ? [{ ...photo, ...(crops.has(index) ? { crop: crops.get(index) } : {}) }] : [],
  );
}

/**
 * The line attributes for a gift pack printed from these photos: the gift
 * marker, then "Artwork", "Artwork 2" … with a "Crop n" note where one exists.
 */
export function giftLineAttributes(photos: SavedGiftPhoto[]): Attribute[] {
  const attributes: Attribute[] = [{ key: GIFT_ATTRIBUTE, value: "1" }];
  const numbered = (key: string, index: number) =>
    index === 0 ? key : `${key} ${index + 1}`;

  photos.forEach(({ url, crop }, index) => {
    attributes.push({ key: numbered(CUSTOM_ART_ATTRIBUTE, index), value: url });

    const note = crop?.trim();
    if (note) {
      attributes.push({
        key: numbered(CUSTOM_CROP_ATTRIBUTE, index),
        value: note.slice(0, 200),
      });
    }
  });

  return attributes;
}

/** Photos put aside when the gift left the cart, and which pack they were for. */
export type SavedGift = { handle: string; photos: SavedGiftPhoto[] };

/**
 * Reads GIFT_SAVED_PHOTOS_ATTRIBUTE. Anything that doesn't look like what
 * saveGiftPhotos wrote is ignored rather than trusted: only https addresses
 * come back, at most GIFT_PHOTOS of them.
 */
export function savedGiftPhotos(cart: Cart): SavedGift | null {
  const raw = cart.attributes?.find(
    (attribute) => attribute.key === GIFT_SAVED_PHOTOS_ATTRIBUTE,
  )?.value;
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { handle, photos } = parsed as Record<string, unknown>;
    if (typeof handle !== "string" || !Array.isArray(photos)) return null;

    const clean = photos.flatMap((photo): SavedGiftPhoto[] => {
      if (typeof photo !== "object" || photo === null) return [];
      const { url, crop } = photo as Record<string, unknown>;
      if (typeof url !== "string" || !url.startsWith("https://")) return [];
      return [typeof crop === "string" && crop ? { url, crop } : { url }];
    });

    return clean.length > 0
      ? { handle, photos: clean.slice(0, GIFT_PHOTOS) }
      : null;
  } catch {
    return null;
  }
}

export function giftPhotoCount(line: CartLine): number {
  return giftPhotos(line).length;
}

/** The gift line, if it is still waiting for some of its photos. */
export function giftNeedsPhotos(cart: Cart | null): CartLine | null {
  const gift = cart?.lines.nodes.find(isGiftLine);
  return gift && giftPhotoCount(gift) < GIFT_PHOTOS ? gift : null;
}

/**
 * What the gift's own code took off this line.
 *
 * The code is a fixed amount off the gift products, once per order, and
 * Shopify spreads such a discount over every line of those products. When the
 * customer also buys a pack of the same prints, the gift and that pack each
 * get about half: the gift shows ₹50 and so does the pack. The order total is
 * right; the lines are not. Recognised by the alias the browser sees, so a
 * server caller passes its cart through cartForBrowser first.
 */
function giftDiscountOn(line: CartLine): number {
  return line.discountAllocations
    .filter((allocation) => allocation.code === GIFT_DISCOUNT_ALIAS)
    .reduce((sum, allocation) => sum + Number(allocation.discountedAmount.amount), 0);
}

/** The gift code's share that landed on lines other than the gift. */
function giftDiscountSpill(cart: Cart): number {
  return cart.lines.nodes
    .filter((line) => !isGiftLine(line))
    .reduce((sum, line) => sum + giftDiscountOn(line), 0);
}

/**
 * What a line really costs the customer, with the gift's discount moved back
 * onto the gift: the gift then reads free and a bought pack its full price.
 */
export function lineDisplayTotal(cart: Cart, line: CartLine): number {
  const amount = Number(line.cost.totalAmount.amount);
  const shown = isGiftLine(line)
    ? amount - giftDiscountSpill(cart)
    : amount + giftDiscountOn(line);
  return Math.max(0, Math.round(shown * 100) / 100);
}

/**
 * What the customer is paying for everything except the gift. Pass a server
 * cart through cartForBrowser first (see giftDiscountOn).
 */
export function giftQualifyingTotal(cart: Cart): number {
  const gifts = cart.lines.nodes
    .filter(isGiftLine)
    .reduce((sum, line) => sum + Number(line.cost.totalAmount.amount), 0);

  return Math.max(
    0,
    Number(cart.cost.totalAmount.amount) - gifts + giftDiscountSpill(cart),
  );
}

/**
 * Hidden cart attribute holding the photos of a gift that came out of the
 * cart, so they come back with it (see enforceGift in shopify/cart.ts).
 */
export const GIFT_SAVED_PHOTOS_ATTRIBUTE = "_gift_photos";

/**
 * The gift is in the cart only while the order pays GIFT_THRESHOLD or more
 * after bundle discounts. A poster added that moves the cart to a bigger
 * bundle can bring it under, and then the gift comes out (its photos kept).
 */
export function qualifiesForGift(cart: Cart): boolean {
  return giftQualifyingTotal(cart) >= GIFT_THRESHOLD;
}

/**
 * The bundles Shopify has actually applied to this cart: none, one, or one of
 * each type (see BUNDLE_LIMIT).
 *
 * Read off `discountCodes[].applicable` — Shopify's verdict — not off how many
 * posters are in the basket.
 */
export function appliedBundles(cart: Cart): Bundle[] {
  return cart.discountCodes.flatMap((discount) => {
    const bundle = discount.applicable
      ? ALL_BUNDLES.find((entry) => entry.code === discount.code)
      : undefined;
    return bundle ? [bundle] : [];
  });
}

/**
 * Whether the cart holds more bundle codes than BUNDLE_LIMIT allows: one built
 * while bundles still stacked, or one whose last sync failed.
 */
export function hasExtraBundles(cart: Cart): boolean {
  const held = (bundles: Bundle[]) =>
    bundles.filter((bundle) =>
      cart.discountCodes.some((discount) => discount.code === bundle.code),
    ).length;

  return BUNDLE_LIMIT === "per-type"
    ? held(SINGLE_BUNDLES) > 1 || held(SPLIT_BUNDLES) > 1
    : held(ALL_BUNDLES) > 1;
}

/** The cheapest thing on the site, for "from ₹X" copy. Re-exported so that
 *  offer components need only one import. */
export { ENTRY_PRICE };

/**
 * The bundle codes the cart applies on the customer's behalf, retired ones
 * included. With the gift's code they make MANAGED_DISCOUNT_CODES (in
 * lib/gift-code.ts, server-only).
 */
const ALL_BUNDLES: Bundle[] = [...SINGLE_BUNDLES, ...SPLIT_BUNDLES];

export const BUNDLE_DISCOUNT_CODES: string[] = [
  ...ALL_BUNDLES.map((bundle) => bundle.code),
  ...RETIRED_BUNDLE_CODES,
];

/**
 * How many units a cart holds on each ladder.
 *
 * One function for both sides of the wire: the server uses it to decide which
 * codes to put on the cart, the drawer uses it to word the nudge. They used to
 * count separately — the server by asking Shopify which handles were tagged
 * `split`, the drawer by reading tags off the line — and disagreed about the
 * same basket.
 *
 * A custom poster is a single poster like any other and counts on the single
 * ladder; the custom split poster counts on the split one.
 *
 * Not counted on either ladder: the gift, accessories, and mini and retro
 * prints, which are packs of small prints rather than posters. The rule is
 * bundleLadderFor, shared with the Shopify lists the discounts point at.
 */
export function bundleQuantities(cart: Cart): {
  singleQuantity: number;
  splitQuantity: number;
} {
  const { single, split } = bundleUnitPrices(cart);
  return { singleQuantity: single.length, splitQuantity: split.length };
}

/** The price of every unit on each ladder, cheapest first. */
function bundleUnitPrices(cart: Cart): { single: number[]; split: number[] } {
  const prices = { single: [] as number[], split: [] as number[] };

  for (const line of cart.lines.nodes) {
    if (isGiftLine(line)) continue;

    const ladder = bundleLadderFor(line.merchandise.product);
    if (ladder !== "single" && ladder !== "split") continue;
    const price = Number(line.merchandise.price.amount);
    for (let unit = 0; unit < line.quantity; unit++) prices[ladder].push(price);
  }

  prices.single.sort((a, b) => a - b);
  prices.split.sort((a, b) => a - b);
  return prices;
}

/**
 * The rungs a quantity can actually claim, most generous first.
 *
 * A rung is claimable once the cart holds its full `total` — the paid posters
 * AND the free ones. That is how Shopify evaluates a buy-X-get-Y, verified on
 * the live store: seven posters with BUY4GET3FREE gives three free, but five
 * or six with the same code gives nothing, and seven with BUY6GET12FREE gives
 * nothing either (it wants eighteen).
 *
 * The earlier version compared against `pay`, so seven posters were handed
 * the buy-6 code — which Shopify rejected, leaving the cart at full price.
 * Since every rung's `pay` is below the next rung's `total`, that mistake
 * meant no bundle ever applied below 36 posters.
 */
export function claimableBundles(bundles: Bundle[], quantity: number): Bundle[] {
  return bundles
    .filter((bundle) => quantity >= bundle.total)
    .sort((a, b) => bundleFreeCount(b) - bundleFreeCount(a));
}

/** The best rung a quantity can claim, or null below the first one. */
export function bundleForQuantity(
  bundles: Bundle[],
  quantity: number,
): Bundle | null {
  return claimableBundles(bundles, quantity)[0] ?? null;
}

/**
 * What `quantity` of one product comes to once its own bundle is applied. The
 * product page has no cart to ask, and free delivery is judged on this figure:
 * seven A5 posters are ₹553, but ₹316 after buy 4 get 3.
 */
export function subtotalAfterBundle(
  product: { handle: string; tags?: string[] },
  unitPrice: number,
  quantity: number,
): number {
  const ladder = bundleLadderFor(product);
  const bundle =
    ladder === "single" || ladder === "split"
      ? bundleForQuantity(ladder === "split" ? SPLIT_BUNDLES : SINGLE_BUNDLES, quantity)
      : null;
  return unitPrice * (quantity - (bundle ? bundleFreeCount(bundle) : 0));
}

/**
 * The bundles a cart could have, one list per bundle BUNDLE_LIMIT allows, each
 * with the one that saves the customer most first.
 *
 * The cart takes the first of each list; the rest are what syncCartDiscounts
 * falls back to when Shopify refuses it, so a cart of ten where two posters
 * fall outside the discount's collections still lands on buy-4 instead of
 * being offered buy-5 alone and getting nothing.
 *
 * What a bundle saves is worked out the way Shopify does it: the cheapest
 * units are the free ones. It only decides the order here. The amount the
 * customer sees is always Shopify's.
 */
export function bundleCandidates(cart: Cart): Bundle[][] {
  const prices = bundleUnitPrices(cart);
  const claimable = (bundles: Bundle[], units: number[]) =>
    claimableBundles(bundles, units.length).map((bundle) => ({
      bundle,
      saves: units
        .slice(0, bundleFreeCount(bundle))
        .reduce((sum, price) => sum + price, 0),
    }));

  const single = claimable(SINGLE_BUNDLES, prices.single);
  const split = claimable(SPLIT_BUNDLES, prices.split);

  return (BUNDLE_LIMIT === "per-type" ? [single, split] : [[...single, ...split]]).map(
    (list) => list.sort((a, b) => b.saves - a.saves).map(({ bundle }) => bundle),
  );
}

/**
 * The next rung up from where a quantity currently sits, if there is one.
 *
 * Powers the "add 3 more and get 3 free" nudge. Measured against `total` for
 * the same reason as claimableBundles: the customer has to put the free
 * posters in the cart themselves, so the distance that matters is to the full
 * set. Returns null on the top rung, so the cart stops pushing once there is
 * nothing left to earn.
 */
export function nextBundle(
  bundles: Bundle[],
  quantity: number,
): Bundle | null {
  return (
    [...bundles]
      .sort((a, b) => a.total - b.total)
      .find((bundle) => quantity < bundle.total) ?? null
  );
}
