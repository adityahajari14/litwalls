import "server-only";

import { cookies } from "next/headers";

import { storefront, ShopifyError } from "@/lib/shopify/client";
import {
  ADD_CART_LINES,
  CREATE_CART,
  GET_CART,
  REMOVE_CART_LINES,
  UPDATE_CART_ATTRIBUTES,
  UPDATE_CART_DISCOUNTS,
  UPDATE_CART_LINES,
} from "@/lib/shopify/queries";
import {
  bundleCandidates,
  DEFAULT_GIFT_OPTION,
  GIFT_CHOICE_COOKIE,
  GIFT_DECLINED_COOKIE,
  GIFT_OPTIONS,
  GIFT_SAVED_PHOTOS_ATTRIBUTE,
  giftLineAttributes,
  giftPhotos,
  isGiftLine,
  savedGiftPhotos,
  qualifiesForGift,
  type GiftOption,
} from "@/lib/offers";
import { cartForBrowser, GIFT_CODE } from "@/lib/gift-code";
import { admin } from "@/lib/shopify/admin";
import { getProduct } from "@/lib/shopify/products";
import { variantForOptions } from "@/lib/shopify/types";
import { CUSTOM_ART_ATTRIBUTE } from "@/lib/custom-poster";
import { isCustomProduct } from "@/lib/product";
import type {
  Attribute,
  Cart,
  CartLine,
  CartMutationPayload,
} from "@/lib/shopify/types";

/**
 * A line to add to the cart. `attributes` rides along as line-item properties
 * — Shopify carries them onto the order, which is how a custom poster's
 * artwork URL reaches fulfilment.
 */
export type CartLineInput = {
  merchandiseId: string;
  quantity: number;
  attributes?: Attribute[];
};

export const CART_COOKIE = "litwalls_cart_id";

/** Shopify expires idle carts after 10 days; match it so we never hold a dead id. */
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 10;

export async function getCartId() {
  const store = await cookies();
  return store.get(CART_COOKIE)?.value ?? null;
}

/** Only callable from a Server Action or Route Handler. */
export async function setCartId(id: string) {
  const store = await cookies();
  store.set(CART_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
}

/** The pack the customer picked, if they have. */
export async function getGiftChoice(): Promise<GiftOption | undefined> {
  const store = await cookies();
  const value = store.get(GIFT_CHOICE_COOKIE)?.value;
  return GIFT_OPTIONS.find((option) => option.id === value);
}

/** Only callable from a Server Action or Route Handler. */
export async function setGiftChoice(id: GiftOption["id"]) {
  const store = await cookies();
  store.set(GIFT_CHOICE_COOKIE, id, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
}

async function giftDeclined(): Promise<boolean> {
  const store = await cookies();
  return store.get(GIFT_DECLINED_COOKIE)?.value === "1";
}

/** Only callable from a Server Action or Route Handler. */
export async function setGiftDeclined(declined: boolean) {
  const store = await cookies();
  if (!declined) {
    store.delete(GIFT_DECLINED_COOKIE);
    return;
  }
  store.set(GIFT_DECLINED_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
}

/** Remembered briefly: this is asked on every cart change. */
let giftCodeStatus: { live: boolean; until: number } | null = null;

/**
 * Whether the gift's discount code exists and is active in Shopify. Without it
 * the pack would be charged at full price, so the cart neither offers nor adds
 * it. Lets the code go live before or after a deploy, in either order.
 */
export async function giftOfferLive(): Promise<boolean> {
  if (giftCodeStatus && giftCodeStatus.until > Date.now()) {
    return giftCodeStatus.live;
  }

  let live = false;
  try {
    const data = await admin<{
      codeDiscountNodeByCode: {
        codeDiscount: { status?: string } | null;
      } | null;
    }>(
      `query($code: String!) {
        codeDiscountNodeByCode(code: $code) {
          codeDiscount { ... on DiscountCodeBasic { status } }
        }
      }`,
      { code: GIFT_CODE },
    );
    live = data.codeDiscountNodeByCode?.codeDiscount?.status === "ACTIVE";
  } catch (error) {
    console.error("Couldn't check the gift code", error);
  }

  giftCodeStatus = { live, until: Date.now() + 5 * 60 * 1000 };
  return live;
}

/** The cart line variant for a gift pack, if it can be bought right now. */
export async function giftVariant(option: GiftOption) {
  const product = await getProduct(option.handle);
  const variant = product ? variantForOptions(product, option.selections) : null;
  return variant?.availableForSale ? variant : null;
}

export async function clearCartId() {
  const store = await cookies();
  store.delete(CART_COOKIE);
}

function unwrap(payload: CartMutationPayload): Cart {
  if (payload.userErrors.length) {
    throw new ShopifyError(
      payload.userErrors.map((error) => error.message).join("; "),
      payload.userErrors,
    );
  }
  if (!payload.cart) {
    throw new ShopifyError("Cart mutation returned no cart");
  }
  return payload.cart;
}

/**
 * Reads the current cart. Returns null when there is no cart cookie, or when
 * the id is stale — Shopify answers `cart: null` for an expired or completed
 * cart, and we must not treat that as an error.
 */
export async function getCart(): Promise<Cart | null> {
  const id = await getCartId();
  if (!id) return null;

  const data = await storefront<{ cart: Cart | null }>(GET_CART, {
    variables: { id },
  });

  return data.cart;
}

/**
 * The shopper's Shopify visitor ids, sent with every cart change the way
 * Hydrogen's own cart does. Shopify's analytics joins a cart to a session
 * through these: without them every cart looks like it came from nobody, so
 * "Added to cart" in Shopify's reports stays at zero however many carts
 * there are. The ids live in the _shopify_y / _shopify_s cookies that
 * ShopifyAnalytics keeps alive on litwalls.in.
 *
 * A request with no visitor (a webhook) simply sends none.
 */
async function visitorHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const storefrontId = process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID;
  if (storefrontId) headers["Shopify-Storefront-Id"] = storefrontId;

  try {
    const store = await cookies();
    const uniqueToken = store.get("_shopify_y")?.value;
    const visitToken = store.get("_shopify_s")?.value;
    if (uniqueToken) {
      headers["Shopify-Storefront-Y"] = uniqueToken;
      headers["X-Shopify-UniqueToken"] = uniqueToken;
    }
    if (visitToken) {
      headers["Shopify-Storefront-S"] = visitToken;
      headers["X-Shopify-VisitToken"] = visitToken;
    }
  } catch {
    // Outside a request there are no cookies to read; the cart works without.
  }

  return headers;
}

export async function createCart(lines: CartLineInput[] = []): Promise<Cart> {
  const data = await storefront<{ cartCreate: CartMutationPayload }>(
    CREATE_CART,
    { variables: { lines }, headers: await visitorHeaders() },
  );

  return unwrap(data.cartCreate);
}

export async function addCartLines(
  cartId: string,
  lines: CartLineInput[],
): Promise<Cart> {
  const data = await storefront<{ cartLinesAdd: CartMutationPayload }>(
    ADD_CART_LINES,
    { variables: { cartId, lines }, headers: await visitorHeaders() },
  );

  return unwrap(data.cartLinesAdd);
}

export async function updateCartLines(
  cartId: string,
  lines: {
    id: string;
    quantity?: number;
    attributes?: Attribute[];
    merchandiseId?: string;
  }[],
): Promise<Cart> {
  const data = await storefront<{ cartLinesUpdate: CartMutationPayload }>(
    UPDATE_CART_LINES,
    { variables: { cartId, lines }, headers: await visitorHeaders() },
  );

  return unwrap(data.cartLinesUpdate);
}

export async function removeCartLines(
  cartId: string,
  lineIds: string[],
): Promise<Cart> {
  const data = await storefront<{ cartLinesRemove: CartMutationPayload }>(
    REMOVE_CART_LINES,
    { variables: { cartId, lineIds }, headers: await visitorHeaders() },
  );

  return unwrap(data.cartLinesRemove);
}


export async function updateCartDiscounts(
  cartId: string,
  discountCodes: string[],
): Promise<Cart> {
  const data = await storefront<{
    cartDiscountCodesUpdate: CartMutationPayload;
  }>(UPDATE_CART_DISCOUNTS, {
    variables: { cartId, discountCodes },
    headers: await visitorHeaders(),
  });

  return unwrap(data.cartDiscountCodesUpdate);
}

export async function updateCartAttributes(
  cartId: string,
  attributes: Attribute[],
): Promise<Cart> {
  const data = await storefront<{
    cartAttributesUpdate: CartMutationPayload;
  }>(UPDATE_CART_ATTRIBUTES, {
    variables: { cartId, attributes },
    headers: await visitorHeaders(),
  });

  return unwrap(data.cartAttributesUpdate);
}

/**
 * Puts the bundle discount the cart has earned onto the cart.
 *
 * Called after every line change, so "buy 4 get 3 free" applies itself the
 * moment the seventh poster goes in, and steps back down if the customer
 * removes one. The customer never types a code.
 *
 * Three rules this must not break:
 *
 * 1. **Shopify decides.** This nominates codes; whether one is worth anything
 *    is Shopify's call, reported back on `discountCodes[].applicable`. A code
 *    that doesn't exist, or whose collections don't cover what is in the cart,
 *    comes back inapplicable, and the next best bundle is tried instead. The
 *    UI reads that flag rather than assuming the discount landed.
 *
 * 2. **Never more bundles than BUNDLE_LIMIT.** Shopify would stack every code
 *    it is given, and Razorpay would not, so only the best one goes on.
 *
 * 3. **The cart holds only the codes this system owns.** Coupon codes
 *    (order-level codes) are entered at checkout, not in the cart, so any
 *    other code found on the cart is dropped here. One left on would not
 *    reach Razorpay, and the total there would differ from the cart's.
 */
export async function syncCartDiscounts(cart: Cart): Promise<Cart> {
  const lists = bundleCandidates(cart);
  const picks = lists.map(() => 0);

  // The gift's code rides along with the gift line. enforceGift decides
  // whether that line may be there at all.
  const gift = cart.lines.nodes.some(isGiftLine) ? [GIFT_CODE] : [];

  try {
    // Nearly always one pass. Each further one moves past a refused bundle, so
    // it ends when the lists do.
    for (;;) {
      const chosen = lists.map((list, i) => list[picks[i]]?.code);
      cart = await setDiscountCodes(cart, [
        ...chosen.filter((code) => code !== undefined),
        ...gift,
      ]);

      const applicable = new Set(
        cart.discountCodes.filter((d) => d.applicable).map((d) => d.code),
      );
      const refused = chosen.map((code) => code !== undefined && !applicable.has(code));
      if (!refused.includes(true)) return cart;
      refused.forEach((isRefused, i) => {
        if (isRefused) picks[i]++;
      });
    }
  } catch {
    // A discount failure must never cost someone their cart. Return the cart
    // as it stands and let them check out at full price rather than showing
    // an error on an action they didn't take.
    return cart;
  }
}

/**
 * Whether syncCartDiscounts would leave this cart alone: it holds the best
 * codes it has earned and Shopify accepts every one. Lets checkout be prepared
 * ahead without touching the cart.
 */
export function discountsSettled(cart: Cart): boolean {
  const wanted = bundleCandidates(cart).flatMap((list) => list[0]?.code ?? []);
  if (cart.lines.nodes.some(isGiftLine)) wanted.push(GIFT_CODE);

  return (
    wanted.length === cart.discountCodes.length &&
    cart.discountCodes.every(({ code, applicable }, index) => applicable && code === wanted[index])
  );
}

/**
 * Shopify replaces the whole list on every call, so skip the round trip when
 * nothing would change. Order matters for the comparison, not to Shopify.
 */
async function setDiscountCodes(cart: Cart, codes: string[]): Promise<Cart> {
  const current = cart.discountCodes.map((discount) => discount.code);
  const unchanged =
    codes.length === current.length &&
    codes.every((code, index) => code === current[index]);
  return unchanged ? cart : updateCartDiscounts(cart.id, codes);
}


/**
 * Custom-print lines with no artwork attached.
 *
 * A custom print IS its artwork: without the file there is nothing to print,
 * and the order is one that can only be resolved by emailing the customer.
 * The upload form never produces such a line, but the cart is not the upload
 * form — any "add to cart" button that is handed a custom variant makes one.
 *
 * The gift is not judged here: it goes in before its photos, and the cart
 * asks for them.
 */
export function artlessCustomLines(cart: Cart): CartLine[] {
  return cart.lines.nodes.filter((line) => {
    if (!isCustomProduct(line.merchandise.product) || isGiftLine(line)) {
      return false;
    }

    return !line.attributes.some(
      (attribute) => attribute.key === CUSTOM_ART_ATTRIBUTE && attribute.value,
    );
  });
}

/**
 * Takes artless custom lines back out. Returns the lines removed so a caller
 * can tell the customer why something they just added is not there.
 */
export async function withoutArtlessCustomLines(
  cart: Cart,
): Promise<{ cart: Cart; removed: CartLine[] }> {
  const removed = artlessCustomLines(cart);
  if (removed.length === 0) return { cart, removed };

  return {
    cart: await removeCartLines(
      cart.id,
      removed.map((line) => line.id),
    ),
    removed,
  };
}

/**
 * Makes the cart's free gift match what the order has earned: one pack while
 * the order qualifies, none otherwise.
 *
 * Expects a cart whose bundle codes are already settled (syncCartDiscounts
 * runs first), because the threshold counts what is paid after them. The pack
 * goes in without photos; the cart then asks for them.
 *
 * Not added when the customer removed it themselves, or while the gift's code
 * isn't live in Shopify (the pack would be charged).
 */
export async function enforceGift(cart: Cart): Promise<Cart> {
  const gifts = cart.lines.nodes.filter(isGiftLine);
  // Masked so the gift code reads as the alias offers.ts looks for.
  const qualifies = qualifiesForGift(cartForBrowser(cart));
  const keep = qualifies ? gifts[0] : undefined;

  const extra = gifts.filter((line) => line !== keep);
  if (extra.length > 0) cart = await removeGiftLines(cart, extra);

  if (keep && keep.quantity !== 1) {
    cart = await updateCartLines(cart.id, [{ id: keep.id, quantity: 1 }]);
  }

  if (!keep && qualifies && !(await giftDeclined()) && (await giftOfferLive())) {
    // The pack the customer picked always wins. Photos saved when the gift last
    // left the cart come back with it only on the pack they were for (the two
    // print in different shapes); they decide the pack only if none was picked.
    const saved = savedGiftPhotos(cart);
    const option =
      (await getGiftChoice()) ??
      GIFT_OPTIONS.find((entry) => entry.handle === saved?.handle) ??
      GIFT_OPTIONS.find((entry) => entry.id === DEFAULT_GIFT_OPTION)!;
    const variant = await giftVariant(option);
    if (variant) {
      const photos = saved?.handle === option.handle ? saved.photos : [];
      cart = await addCartLines(cart.id, [
        {
          merchandiseId: variant.id,
          quantity: 1,
          attributes: giftLineAttributes(photos),
        },
      ]);
      if (photos.length > 0) cart = await setSavedGiftPhotos(cart, null);
    }
  }

  return cart;
}

/** Writes (or, with null, clears) the photos put aside for the gift. */
async function setSavedGiftPhotos(
  cart: Cart,
  saved: { handle: string; photos: ReturnType<typeof giftPhotos> } | null,
): Promise<Cart> {
  const others = cart.attributes.filter(
    (attribute) => attribute.key !== GIFT_SAVED_PHOTOS_ATTRIBUTE,
  );
  if (!saved && others.length === cart.attributes.length) return cart;

  return updateCartAttributes(
    cart.id,
    saved
      ? [...others, { key: GIFT_SAVED_PHOTOS_ATTRIBUTE, value: JSON.stringify(saved) }]
      : others,
  );
}

/**
 * Takes gift lines out of the cart, first putting aside the photos of the one
 * with the most, so they return if the gift does (enforceGift). Every path
 * that removes the gift goes through here. Saving is best effort: a failure
 * must not keep a gift the order hasn't earned in the cart.
 */
export async function removeGiftLines(
  cart: Cart,
  lines: CartLine[],
): Promise<Cart> {
  const withPhotos = lines
    .map((line) => ({ line, photos: giftPhotos(line) }))
    .filter(({ photos }) => photos.length > 0)
    .sort((a, b) => b.photos.length - a.photos.length)[0];

  if (withPhotos) {
    try {
      cart = await setSavedGiftPhotos(cart, {
        handle: withPhotos.line.merchandise.product.handle,
        photos: withPhotos.photos,
      });
    } catch (error) {
      console.error("Couldn't save the gift's photos", error);
    }
  }

  return removeCartLines(
    cart.id,
    lines.map((line) => line.id),
  );
}

/**
 * The ₹798 rule, checked once more as checkout starts: a gift the order has
 * not earned (on what it pays after bundles) comes out, and its code with it. The cart normally never gets here — every
 * change and every read reconciles — so this guards a cart that was changed
 * some other way between the last read and the checkout button.
 */
export async function withoutUnearnedGift(cart: Cart): Promise<Cart> {
  const gifts = cart.lines.nodes.filter(isGiftLine);
  if (gifts.length === 0 || qualifiesForGift(cartForBrowser(cart))) return cart;

  return syncCartDiscounts(await removeGiftLines(cart, gifts));
}

/**
 * Takes the gift back out if Shopify is charging for it after all: its code
 * was refused (not combinable with this basket, or switched off). A "free"
 * pack that adds ₹99 to the total is worse than none.
 */
export async function withoutChargedGift(cart: Cart): Promise<Cart> {
  const gift = cart.lines.nodes.find(isGiftLine);
  if (!gift || Number(gift.cost.totalAmount.amount) === 0) return cart;

  const codeApplies = cart.discountCodes.some(
    (discount) => discount.code === GIFT_CODE && discount.applicable,
  );
  if (codeApplies) return cart;

  console.warn("Free gift was charged; removed it", cart.discountCodes);
  return removeGiftLines(cart, [gift]);
}
