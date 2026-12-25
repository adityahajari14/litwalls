"use server";


import {
  createStagedUpload,
  getArtworkFiles,
  type StagedTarget,
} from "@/lib/shopify/admin";
import { createArtworkFile, uploadFolder } from "@/lib/shopify/file-folders";
import {
  addCartLines,
  artlessCustomLines,
  createCart,
  enforceGift,
  getCart,
  getCartId,
  giftOfferLive,
  giftVariant,
  removeCartLines,
  removeGiftLines,
  setCartId,
  setGiftChoice,
  setGiftDeclined,
  syncCartDiscounts,
  updateCartLines,
  withoutArtlessCustomLines,
  withoutChargedGift,
  type CartLineInput,
} from "@/lib/shopify/cart";
import { saveStockAlert } from "@/lib/shopify/stock-alert";
import {
  checkFile,
  CUSTOM_ART_ATTRIBUTE,
  CUSTOM_CROP_ATTRIBUTE,
  CUSTOM_NOTE_ATTRIBUTE,
  MAX_UPLOAD_BYTES,
} from "@/lib/custom-poster";
import {
  GIFT_ATTRIBUTE,
  GIFT_PHOTOS,
  giftPhotos,
  GIFT_OPTIONS,
  giftLineAttributes,
  hasExtraBundles,
  isGiftLine,
  qualifiesForGift,
  type GiftOption,
} from "@/lib/offers";
import {
  customProductConfig,
  isPhotoSet,
  MAX_POSTER_COPIES,
  MAX_POSTERS,
  MAX_SET_COPIES,
  MAX_SET_PHOTOS,
  photoCountFor,
  takesManyImages,
} from "@/lib/custom-products";
import { sizeChoices } from "@/lib/cart-sizes";
import { joinedNotes, partsOf } from "@/lib/joined-lines";
import { hasBorderChoice, isBorderless, withBorder } from "@/lib/poster-border";
import { getOrder } from "@/lib/customer-account/customer";
import { ShopifyError, storefront } from "@/lib/shopify/client";
import { cartForBrowser, MANAGED_DISCOUNT_CODES } from "@/lib/gift-code";
import { getProduct } from "@/lib/shopify/products";
import type { Attribute, Cart } from "@/lib/shopify/types";

export type CartActionResult = { ok: true } | { ok: false; message: string };

/**
 * Brings the cart's automatic parts in line with what's in it.
 *
 * Order matters: the bundle codes are settled first, then the gift is checked,
 * because its threshold counts what is paid after those discounts. If that
 * adds or removes the gift, the codes are settled once more so its own code
 * follows it. The gift is never counted toward a bundle, so that second pass
 * cannot change Shopify's ruling on the bundles.
 *
 * Before either, any custom print that has lost — or never had — its artwork
 * is taken out (see artlessCustomLines). Doing it here means a cart that got
 * into that state before the guard existed heals on its next change, and that
 * such a line is never counted toward a bundle it will not be part of.
 *
 * Never throws. Everything here is a bonus on top of a cart change that has
 * already succeeded; a failed discount sync must not turn "added to cart" into
 * an error, or — as it used to in addItem — into a brand-new cart.
 */
async function reconcileCart(cart: Cart): Promise<void> {
  try {
    const { cart: printable } = await withoutArtlessCustomLines(cart);
    const withCodes = await syncCartDiscounts(printable);
    const withGift = await enforceGift(withCodes);
    const settled =
      withGift === withCodes ? withGift : await syncCartDiscounts(withGift);
    await withoutChargedGift(settled);
  } catch (error) {
    console.error("Cart reconcile failed", error);
  }
}

function toResult(error: unknown): Extract<CartActionResult, { ok: false }> {
  if (error instanceof ShopifyError) {
    return { ok: false, message: error.message };
  }
  console.error("Cart action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

/** What the customer is told when a custom print arrives without its file. */
const NEEDS_ARTWORK =
  "Custom prints need your artwork. Upload it and we'll add it to your cart.";

/**
 * Adds lines to the visitor's cart in one step, creating the cart if there
 * isn't one. Several lines go in together or not at all, so a customer adding
 * three packs never ends up with two.
 *
 * Not exported, and that matters: every export of this file is a Server Action
 * callable from any browser. This takes line ATTRIBUTES, which is how artwork
 * gets attached to an order — so it stays private, and the two exports below
 * decide what attributes a caller is allowed to set.
 */
async function addLines(lines: CartLineInput[]): Promise<CartActionResult> {
  if (lines.length === 0 || lines.some((line) => !line.merchandiseId)) {
    return { ok: false, message: "This product is unavailable." };
  }
  const added = new Set(lines.map((line) => line.merchandiseId));

  /**
   * Settles a cart that has just had the lines added, and says whether they
   * survived. A custom print with no artwork does not: it is taken straight
   * back out, and the customer is told why instead of finding an unprintable
   * poster in their cart.
   */
  const settle = async (cart: Cart): Promise<CartActionResult> => {
    const { cart: printable, removed } = await withoutArtlessCustomLines(cart);
    await reconcileCart(printable);

    return removed.some((entry) => added.has(entry.merchandise.id))
      ? { ok: false, message: NEEDS_ARTWORK }
      : { ok: true };
  };

  try {
    const cartId = await getCartId();

    if (cartId) {
      let existing: Cart | null = null;
      try {
        existing = await addCartLines(cartId, lines);
      } catch {
        // The cookie outlived the cart (expired, or checkout completed).
        // Fall through and start a new one rather than surfacing an error.
      }

      // Only the add itself is allowed to send us to a fresh cart. This used
      // to wrap the reconcile too, so a hiccup while syncing discounts — after
      // the item was already in — replaced the customer's whole basket with a
      // new one holding just this line.
      if (existing) return await settle(existing);
    }

    const cart = await createCart(lines);
    await setCartId(cart.id);
    return await settle(cart);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Adds a catalogue product. Takes no attributes on purpose — see addLines —
 * only whether the customer wants it without a border. A custom-print variant
 * passed here is refused, since it would arrive with no artwork; those go
 * through addCustomUpload.
 */
export async function addItem(
  merchandiseId: string,
  quantity = 1,
  noBorder = false,
): Promise<CartActionResult> {
  return addLines([
    { merchandiseId, quantity, attributes: withBorder([], noBorder === true) },
  ]);
}

export async function updateItemQuantity(
  lineId: string,
  quantity: number,
): Promise<CartActionResult> {
  try {
    const cartId = await getCartId();
    if (!cartId) return { ok: false, message: "Your cart has expired." };

    const cart =
      quantity <= 0
        ? await removeCartLines(cartId, [lineId])
        : await updateCartLines(cartId, [{ id: lineId, quantity }]);

    // Re-evaluated on every change, so the discount steps down when the
    // customer drops below a rung, not just up when they cross one.
    await reconcileCart(cart);

    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

export async function removeItem(lineId: string): Promise<CartActionResult> {
  try {
    const cartId = await getCartId();
    if (!cartId) return { ok: false, message: "Your cart has expired." };

    const before = await getCart();
    const gift = before?.lines.nodes.find(
      (line) => line.id === lineId && isGiftLine(line),
    );

    // Taking the gift out is a choice; don't put it straight back. Its photos
    // are kept for when the customer picks it again.
    const cart =
      before && gift
        ? await removeGiftLines(before, [gift])
        : await removeCartLines(cartId, [lineId]);
    if (gift) await setGiftDeclined(true);

    await reconcileCart(cart);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Used by the client to load the cart, and to re-read it after a mutation.
 *
 * Every read the site makes goes through here, which makes it the place to
 * catch a cart that already holds a custom print with no artwork, or a free
 * gift it is no longer entitled to — one built before these guards existed,
 * or by any route around them. Such a cart is put right before the customer ever
 * sees it, rather than on whatever change they happen to make next. So is one
 * still holding a code typed in the cart before codes moved to checkout, or
 * more bundles than one order can have.
 */
export async function fetchCart() {
  try {
    const cart = await getCart();
    if (!cart) return cart;

    const gifts = cart.lines.nodes.filter(isGiftLine);
    const giftWrong =
      gifts.length > 1 || (gifts.length === 1 && !qualifiesForGift(cartForBrowser(cart)));
    const managed = new Set(MANAGED_DISCOUNT_CODES);
    const typedCode = cart.discountCodes.some(
      (discount) => !managed.has(discount.code),
    );
    if (
      artlessCustomLines(cart).length === 0 &&
      !giftWrong &&
      !typedCode &&
      !hasExtraBundles(cart)
    ) {
      return cartForBrowser(cart);
    }

    await reconcileCart(cart);
    const settled = await getCart();
    return settled && cartForBrowser(settled);
  } catch {
    return null;
  }
}

export async function subscribeToStockAlert(
  address: string,
  productHandle: string,
): Promise<CartActionResult> {
  const email = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Enter a valid email address." };
  }
  if (typeof productHandle !== "string" || !/^[a-z0-9-]{1,220}$/.test(productHandle)) {
    return { ok: false, message: "Please reload the page and try again." };
  }

  try {
    await saveStockAlert(email, productHandle);
    return { ok: true };
  } catch {
    return { ok: false, message: "We couldn't save your email. Please try again." };
  }
}

/* ---------------------------------------------------------------- custom */

export type StagedUploadResult =
  | { ok: true; target: StagedTarget }
  | { ok: false; message: string };

/**
 * Step 1 of the custom print flow: hand the browser a pre-signed target so it
 * can upload the artwork straight to Shopify, bypassing this server entirely.
 *
 * Only the file's *metadata* crosses this boundary, which is what keeps the
 * request under the Server Action body limit — the bytes go direct.
 */
export async function createArtworkUpload(file: {
  name: string;
  type: string;
  size: number;
}): Promise<StagedUploadResult> {
  // The browser already checked this, but the browser is not a trust boundary.
  const problem = checkFile(file, MAX_UPLOAD_BYTES);
  if (problem) return { ok: false, message: problem.message };

  try {
    const target = await createStagedUpload({
      filename: file.name,
      mimeType: file.type,
      fileSize: file.size,
    });

    return { ok: true, target };
  } catch (error) {
    console.error("Staged upload failed", error);
    return {
      ok: false,
      message: "We couldn't start the upload. Please try again.",
    };
  }
}

export type RegisterArtworkResult =
  | { ok: true; fileId: string }
  | { ok: false; message: string };

/**
 * Step 2: turn the finished upload into a permanent file in the store.
 *
 * The staged upload the browser just wrote to is a holding area that Shopify
 * empties on its own schedule. Putting that address on an order — which is
 * what this flow used to attempt — would leave fulfilment a link that dies
 * before the poster is printed. See createArtworkFile.
 */
export async function registerArtwork(
  resourceUrl: string,
  /** A custom product's handle, or "free-gift": picks the folder in Files. */
  usedFor?: string,
): Promise<RegisterArtworkResult> {
  // Echoed back by the browser, so pinned to Shopify's own upload bucket:
  // `fileCreate` will otherwise fetch any URL it is given into the store.
  let url: URL;
  try {
    url = new URL(resourceUrl);
  } catch {
    return { ok: false, message: "That upload didn't finish. Please try again." };
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "shopify-staged-uploads.storage.googleapis.com"
  ) {
    return { ok: false, message: "That upload didn't finish. Please try again." };
  }

  try {
    return {
      ok: true,
      fileId: await createArtworkFile(url.toString(), uploadFolder(usedFor)),
    };
  } catch (error) {
    console.error("Artwork file creation failed", error);
    return {
      ok: false,
      message: "We couldn't save your artwork. Please try again.",
    };
  }
}

export type CustomUploadResult =
  | CartActionResult
  /** Shopify is still processing the file. Call again with the same input. */
  | { ok: false; processing: true; message: string };

/** How long one call waits for Shopify before handing back to the browser. */
const PROCESSING_WAIT_MS = 8_000;
const PROCESSING_POLL_MS = 800;

const ARTWORK_ID = /^gid:\/\/shopify\/MediaImage\/\d+$/;
const BAD_ARTWORK = "That artwork isn't valid. Please upload it again.";

type ArtworkUrls =
  | { ok: true; urls: string[] }
  | Extract<CustomUploadResult, { ok: false }>;

/**
 * The permanent addresses of uploaded files, looked up from their ids so the
 * only thing that can reach an order as "Artwork" is a real file in this store.
 *
 * Shopify processes a new file in the background. This waits a short while
 * and, if one is still not ready, says so with `processing: true`.
 */
async function artworkUrls(fileIds: string[]): Promise<ArtworkUrls> {
  const deadline = Date.now() + PROCESSING_WAIT_MS;
  const urls = new Map<string, string>();

  // Every file is asked about at once, and again only while some are still
  // processing: a set of 30 photos is one lookup, not 30.
  for (;;) {
    const waiting = [...new Set(fileIds)].filter((id) => !urls.has(id));
    if (waiting.length === 0) break;

    const files = await getArtworkFiles(waiting);
    for (const [index, file] of files.entries()) {
      if (file.status === "ready") urls.set(waiting[index], file.url);
      if (file.status === "failed") {
        console.error("Artwork processing failed", waiting[index], file.message);
        return {
          ok: false,
          message:
            "We couldn't process that image. Try saving it as a JPG and uploading again.",
        };
      }
    }

    if (urls.size < new Set(fileIds).size) {
      if (Date.now() + PROCESSING_POLL_MS > deadline) {
        return {
          ok: false,
          processing: true,
          message: "Your artwork is still processing. Give it a moment and try again.",
        };
      }
      await new Promise((resolve) => setTimeout(resolve, PROCESSING_POLL_MS));
    }
  }

  return { ok: true, urls: fileIds.map((id) => urls.get(id)!) };
}

/** "Artwork", "Artwork 2" … so the first reads like any single custom print. */
function numbered(key: string, index: number) {
  return index === 0 ? key : `${key} ${index + 1}`;
}

export type CustomUploadPhoto = {
  fileId: string;
  /** Set only when the crop could not be baked into the uploaded file. */
  crop?: string;
};

/** One line of a custom order: a variant and the photos printed for it. */
export type CustomUploadPack = {
  variantId: string;
  photos: CustomUploadPhoto[];
};

/**
 * Step 3: add custom prints to the cart, with each artwork's permanent address
 * attached as a line-item attribute so it travels through to the order.
 *
 * A poster is one pack of one image, and a Custom Poster order can hold
 * several: one line per image, all at the same size. A photo set (Retro
 * Prints, Mini Pocket Prints) carries one photo per print: "Artwork",
 * "Artwork 2" …, the same way the free gift does. A customer with more photos
 * than one pack holds sends several packs, and each becomes its own line. All
 * the lines are added in one step. `quantity` is the copies of every pack.
 *
 * The addresses are looked up from the files' ids, never accepted from the
 * browser, and `processing: true` means the form should ask again — see
 * artworkUrls.
 *
 * Each `variantId` is resolved on the client via `variantForOptions`;
 * Shopify's cart is the price authority regardless of who picked it. It is
 * checked here against the product for how many photos it needs, so a set of
 * 10 can't reach an order with 5.
 */
export async function addCustomUpload({
  handle,
  packs,
  note,
  quantity = 1,
  noBorder = false,
}: {
  handle: string;
  packs: CustomUploadPack[];
  note?: string;
  quantity?: number;
  /** A single poster without its white border; ignored on anything else. */
  noBorder?: boolean;
}): Promise<CustomUploadResult> {
  // Every pack holds at least one photo, so the photo cap bounds the packs too.
  if (!Array.isArray(packs) || packs.length === 0 || packs.length > MAX_SET_PHOTOS) {
    return { ok: false, message: "Pick your options." };
  }
  const photos = packs.flatMap((pack) => (Array.isArray(pack?.photos) ? pack.photos : []));
  if (
    packs.some(
      (pack) =>
        typeof pack?.variantId !== "string" ||
        !Array.isArray(pack.photos) ||
        pack.photos.length === 0,
    ) ||
    photos.some((photo) => !ARTWORK_ID.test(photo?.fileId ?? ""))
  ) {
    return { ok: false, message: BAD_ARTWORK };
  }

  try {
    const config = customProductConfig(handle);
    const product = config ? await getProduct(handle) : null;
    if (!config || !product) return { ok: false, message: "Pick your options." };

    const set = isPhotoSet(config);
    const many = takesManyImages(config);
    if (!set && !many && packs.length > 1) return { ok: false, message: "Pick your options." };
    if (many && packs.length > MAX_POSTERS) {
      return { ok: false, message: `Add up to ${MAX_POSTERS} posters at a time.` };
    }
    if (photos.length > MAX_SET_PHOTOS) {
      return {
        ok: false,
        message: `Add up to ${MAX_SET_PHOTOS} photos at a time.`,
      };
    }

    for (const pack of packs) {
      const variant = product.variants.nodes.find((entry) => entry.id === pack.variantId);
      if (!variant) return { ok: false, message: "Pick your options." };

      const needed = photoCountFor(
        config,
        Object.fromEntries(variant.selectedOptions.map((o) => [o.name, o.value])),
      );
      if (pack.photos.length !== needed) {
        return {
          ok: false,
          message:
            needed === 1
              ? "Upload one image for this print."
              : `Add ${needed} photos, one for each print.`,
        };
      }
    }

    const artwork = await artworkUrls(photos.map((photo) => photo.fileId));
    if (!artwork.ok) return artwork;

    const trimmedNote = note?.trim().slice(0, 500);
    const copies = Math.min(
      set ? MAX_SET_COPIES : MAX_POSTER_COPIES,
      Math.max(1, Math.floor(quantity) || 1),
    );

    let next = 0;
    const lines: CartLineInput[] = packs.map((pack) => {
      const attributes: Attribute[] = [];
      pack.photos.forEach((photo, index) => {
        attributes.push({
          key: numbered(CUSTOM_ART_ATTRIBUTE, index),
          value: artwork.urls[next++],
        });

        const crop = photo.crop?.trim();
        if (crop) {
          attributes.push({
            key: numbered(CUSTOM_CROP_ATTRIBUTE, index),
            value: crop.slice(0, 200),
          });
        }
      });

      // On every pack, since each is printed and packed on its own.
      if (trimmedNote) {
        attributes.push({ key: CUSTOM_NOTE_ATTRIBUTE, value: trimmedNote });
      }

      return {
        merchandiseId: pack.variantId,
        quantity: copies,
        attributes: withBorder(attributes, noBorder === true && hasBorderChoice(product)),
      };
    });

    return await addLines(lines);
  } catch (error) {
    return toResult(error);
  }
}

/* ------------------------------------------------------------- buy again */

const BUY_AGAIN_VARIANTS = /* GraphQL */ `
  query BuyAgainVariants($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        availableForSale
        product {
          handle
        }
      }
    }
  }
`;

export type BuyAgainResult =
  | {
      ok: true;
      /** Posters put back in the cart, counting copies. */
      added: number;
      /** Each variant put back and how many, for add-to-cart analytics. */
      lines: { merchandiseId: string; quantity: number }[];
      /** What couldn't come back, by title, and why. */
      skipped: { title: string; reason: "custom" | "unavailable" }[];
    }
  | { ok: false; message: string; skipped?: { title: string; reason: "custom" | "unavailable" }[] };

/**
 * Puts an earlier order's posters back in the cart.
 *
 * Takes only the order's number: the order itself is read again here with the
 * customer's own session (getOrder), so nobody can reorder someone else's
 * order or slip other items in. The free gift stays behind, custom prints are
 * skipped because their artwork has to be uploaded again (addLines would
 * refuse them anyway), and so is anything no longer on sale.
 */
export async function buyAgain(orderPathId: string): Promise<BuyAgainResult> {
  try {
    const order = typeof orderPathId === "string" ? await getOrder(orderPathId) : null;
    if (!order) {
      return { ok: false, message: "We couldn't open that order. Sign in again and retry." };
    }

    // Keyed by the variant and its border, which are what tell posters apart.
    const wanted = new Map<
      string,
      { variantId: string; noBorder: boolean; title: string; quantity: number }
    >();
    const joinedSeen = new Set<string>();
    const skipped: { title: string; reason: "custom" | "unavailable" }[] = [];
    for (const line of order.lineItems.nodes) {
      if (line.customAttributes.some((attribute) => attribute.key === GIFT_ATTRIBUTE)) continue;
      if (!line.variantId) {
        skipped.push({ title: line.title, reason: "unavailable" });
        continue;
      }
      const joined = joinedNotes(line.customAttributes);
      if (joined) {
        // Its paid and free copies can be two lines that each list them all.
        const key = `${line.variantId}|${joined}`;
        if (joinedSeen.has(key)) continue;
        joinedSeen.add(key);
      }

      for (const part of partsOf({ quantity: line.quantity, attributes: line.customAttributes })) {
        const noBorder = isBorderless(part.attributes);
        const key = `${line.variantId}|${noBorder}`;
        const seen = wanted.get(key);
        wanted.set(key, {
          variantId: line.variantId,
          noBorder,
          title: line.title,
          quantity: (seen?.quantity ?? 0) + part.quantity,
        });
      }
    }

    const posters = [...wanted.values()];
    const ids = [...new Set(posters.map((poster) => poster.variantId))];
    const data =
      ids.length > 0
        ? await storefront<{
            nodes: ({ id: string; availableForSale: boolean; product: { handle: string } } | null)[];
          }>(BUY_AGAIN_VARIANTS, { variables: { ids } })
        : { nodes: [] };

    const lines: CartLineInput[] = [];
    const variants = new Map(ids.map((id, index) => [id, data.nodes[index]]));
    posters.forEach(({ variantId, title, quantity, noBorder }) => {
      const variant = variants.get(variantId);
      if (variant && customProductConfig(variant.product.handle)) {
        skipped.push({ title, reason: "custom" });
      } else if (!variant?.id || !variant.availableForSale) {
        skipped.push({ title, reason: "unavailable" });
      } else {
        lines.push({
          merchandiseId: variant.id,
          quantity: Math.min(quantity, MAX_POSTER_COPIES),
          attributes: withBorder([], noBorder),
        });
      }
    });

    if (lines.length === 0) {
      return {
        ok: false,
        skipped,
        message: skipped.some((entry) => entry.reason === "custom")
          ? "Custom prints need your artwork again, so open them from the shop to reorder."
          : "None of these posters are available right now.",
      };
    }

    const added = await addLines(lines);
    if (!added.ok) return added;
    return {
      ok: true,
      added: lines.reduce((sum, line) => sum + (line.quantity ?? 1), 0),
      lines: lines.map((line) => ({
        merchandiseId: line.merchandiseId,
        quantity: line.quantity ?? 1,
      })),
      skipped,
    };
  } catch (error) {
    return toResult(error);
  }
}

/* ------------------------------------------------------------ line edits */

/**
 * The line the customer is changing, read from the server's own copy of the
 * cart, and every line Shopify split off the same item: a buy-X-get-Y offer
 * can show one item as a paid line and a free one, and a change the customer
 * makes to "their poster" is meant for both. Lines with the same variant and
 * the same attributes can only be such a split, since adding the same thing
 * twice puts it on one line.
 */
async function lineAndTwins(lineId: string) {
  const cart = await getCart();
  const line = cart?.lines.nodes.find((entry) => entry.id === lineId);
  if (!cart || !line) return null;

  const sameAttributes = (a: Attribute[], b: Attribute[]) => {
    const key = (list: Attribute[]) =>
      JSON.stringify(list.map(({ key, value }) => [key, value]).sort());
    return key(a) === key(b);
  };
  const lines = cart.lines.nodes.filter(
    (entry) =>
      entry.id === line.id ||
      (!isGiftLine(entry) &&
        entry.merchandise.id === line.merchandise.id &&
        sameAttributes(entry.attributes, line.attributes)),
  );

  return { cart, line, lines };
}

const LINE_GONE = "That item isn't in your cart any more.";

/** Switches a poster line between a white border and none, and nothing else. */
export async function changeLineBorder(
  lineId: string,
  noBorder: boolean,
): Promise<CartActionResult> {
  if (typeof lineId !== "string" || typeof noBorder !== "boolean") {
    return { ok: false, message: "That border isn't available." };
  }

  try {
    const found = await lineAndTwins(lineId);
    if (!found) return { ok: false, message: LINE_GONE };
    if (isGiftLine(found.line) || !hasBorderChoice(found.line.merchandise.product)) {
      return { ok: false, message: "That border isn't available for this item." };
    }

    const cart = await updateCartLines(
      found.cart.id,
      found.lines.map((line) => ({
        id: line.id,
        merchandiseId: line.merchandise.id,
        quantity: line.quantity,
        attributes: withBorder(
          line.attributes.map(({ key, value }) => ({ key, value })),
          noBorder,
        ),
      })),
    );
    await reconcileCart(cart);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Switches a line to another size of the same product, keeping its quantity
 * and its attributes (a custom print's artwork and note) exactly as the cart
 * has them. Which sizes are allowed is sizeChoices' decision, the same rule
 * the drawer's menu is built from.
 */
export async function changeLineSize(
  lineId: string,
  variantId: string,
): Promise<CartActionResult> {
  if (typeof lineId !== "string" || typeof variantId !== "string") {
    return { ok: false, message: "That size isn't available." };
  }

  try {
    const found = await lineAndTwins(lineId);
    if (!found) return { ok: false, message: LINE_GONE };

    const choice = sizeChoices(found.line)?.find(
      (entry) => entry.variantId === variantId,
    );
    if (!choice || choice.unavailable) {
      return {
        ok: false,
        message:
          choice?.unavailable === "sold out"
            ? `${choice.size} is sold out right now.`
            : "That size isn't available for this item.",
      };
    }
    if (choice.current) return { ok: true };

    const cart = await updateCartLines(
      found.cart.id,
      found.lines.map((line) => ({
        id: line.id,
        merchandiseId: choice.variantId,
        quantity: line.quantity,
        attributes: line.attributes.map(({ key, value }) => ({ key, value })),
      })),
    );
    await reconcileCart(cart);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

/* ------------------------------------------------------------------ gift */

/** The gift packs the cart can offer right now: none until its code is live. */
export async function fetchGiftOptionIds(): Promise<GiftOption["id"][]> {
  try {
    if (!(await giftOfferLive())) return [];

    const variants = await Promise.all(GIFT_OPTIONS.map(giftVariant));
    return GIFT_OPTIONS.filter((_, index) => variants[index]).map(
      (option) => option.id,
    );
  } catch {
    return [];
  }
}

/**
 * Picks which pack the gift is, and puts it (back) in the cart if the order
 * qualifies. Also how a customer who removed the gift gets it back. Switching
 * packs starts the photos again: the two print in different shapes.
 */
export async function setGiftPreference(id: string): Promise<CartActionResult> {
  const option = GIFT_OPTIONS.find((entry) => entry.id === id);
  if (!option) return { ok: false, message: "That isn't a gift option." };

  try {
    await setGiftChoice(option.id);
    await setGiftDeclined(false);

    let cart = await getCart();
    if (cart) {
      const other = cart.lines.nodes.filter(
        (line) =>
          isGiftLine(line) && line.merchandise.product.handle !== option.handle,
      );
      // Swap the pack inside the gift's own line, in one step, rather than
      // removing it and letting the reconcile add the new one.
      const variant = other.length > 0 ? await giftVariant(option) : null;
      const [swap, ...rest] = variant ? other : [];
      if (swap && variant) {
        cart = await updateCartLines(cart.id, [
          {
            id: swap.id,
            merchandiseId: variant.id,
            quantity: 1,
            attributes: [{ key: GIFT_ATTRIBUTE, value: "1" }],
          },
        ]);
      }
      const remove = variant ? rest : other;
      if (remove.length > 0) {
        cart = await removeCartLines(
          cart.id,
          remove.map((line) => line.id),
        );
      }
      await reconcileCart(cart);
    }

    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

export type GiftPhoto =
  | {
      /** A file the browser just uploaded. */
      fileId: string;
      /** Set only when the crop could not be baked into the uploaded file. */
      crop?: string;
    }
  /** One of the photos already on the gift, by its position there. */
  | { kept: number };

/**
 * Attaches the customer's photos to the gift already in the cart, replacing
 * the set it had. A pack is printed from exactly GIFT_PHOTOS photos.
 *
 * New photos arrive as the ids of files the browser uploaded, and their
 * addresses are looked up here. Photos the customer kept are named by position
 * on the line, so only addresses already on it can be carried over.
 */
export async function setGiftPhotos(
  photos: GiftPhoto[],
): Promise<CustomUploadResult> {
  if (!Array.isArray(photos) || photos.length !== GIFT_PHOTOS) {
    return { ok: false, message: `Add ${GIFT_PHOTOS} photos, one for each print.` };
  }
  const fresh = photos.filter(
    (photo): photo is Extract<GiftPhoto, { fileId: string }> =>
      typeof photo === "object" && photo !== null && "fileId" in photo,
  );
  if (fresh.some((photo) => !ARTWORK_ID.test(photo.fileId))) {
    return { ok: false, message: BAD_ARTWORK };
  }

  try {
    const artwork =
      fresh.length > 0
        ? await artworkUrls(fresh.map((photo) => photo.fileId))
        : ({ ok: true, urls: [] } as const);
    if (!artwork.ok) return artwork;

    const cart = await getCart();
    const gift = cart?.lines.nodes.find(isGiftLine);
    if (!cart || !gift) {
      return { ok: false, message: "Your free prints aren't in the cart any more." };
    }

    const saved = giftPhotos(gift);
    const uploaded = [...artwork.urls];
    const final: { url: string; crop?: string }[] = [];

    for (const photo of photos) {
      if ("fileId" in photo) {
        final.push({ url: uploaded.shift()!, crop: photo.crop });
      } else {
        const kept = Number.isInteger(photo?.kept) ? saved[photo.kept] : undefined;
        if (!kept) {
          return {
            ok: false,
            message: "Your photos changed in another tab. Please add them again.",
          };
        }
        final.push(kept);
      }
    }

    const attributes = giftLineAttributes(final);

    await reconcileCart(
      await updateCartLines(cart.id, [{ id: gift.id, attributes }]),
    );
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}
