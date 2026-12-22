"use server";

import { revalidatePath } from "next/cache";

import {
  createArtworkFile,
  createStagedUpload,
  getArtworkFile,
  type StagedTarget,
} from "@/lib/shopify/admin";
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
  setCartId,
  setGiftChoice,
  setGiftDeclined,
  syncCartDiscounts,
  updateCartLines,
  withoutArtlessCustomLines,
  syncGiftFloor,
  withoutChargedGift,
  type CartLineInput,
} from "@/lib/shopify/cart";
import { ShopifyError } from "@/lib/shopify/client";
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
  GIFT_FLOOR_ATTRIBUTE,
  GIFT_PHOTOS,
  giftPhotos,
  GIFT_OPTIONS,
  isGiftLine,
  MANAGED_DISCOUNT_CODES,
  qualifiesForGift,
  type GiftOption,
} from "@/lib/offers";
import { customProductConfig, photoCountFor } from "@/lib/custom-products";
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
 * cannot change Shopify's ruling on the bundles. Last, the gift floor marker
 * is brought up to date, so that adding a poster to a cart that holds the gift
 * keeps it even where the bigger bundle lowers what is paid (giftHeld).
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
    await syncGiftFloor(await withoutChargedGift(settled));
  } catch (error) {
    console.error("Cart reconcile failed", error);
  }
}

function toResult(error: unknown): CartActionResult {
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
 * Adds one line to the visitor's cart, creating the cart if there isn't one.
 *
 * Not exported, and that matters: every export of this file is a Server Action
 * callable from any browser. This takes line ATTRIBUTES, which is how artwork
 * gets attached to an order — so it stays private, and the two exports below
 * decide what attributes a caller is allowed to set.
 */
async function addLine(line: CartLineInput): Promise<CartActionResult> {
  if (!line.merchandiseId) {
    return { ok: false, message: "This product is unavailable." };
  }

  /**
   * Settles a cart that has just had the line added, and says whether the
   * line survived. A custom print with no artwork does not: it is taken
   * straight back out, and the customer is told why instead of finding an
   * unprintable poster in their cart.
   */
  const settle = async (cart: Cart): Promise<CartActionResult> => {
    const { cart: printable, removed } = await withoutArtlessCustomLines(cart);
    await reconcileCart(printable);
    revalidatePath("/", "layout");

    return removed.some((entry) => entry.merchandise.id === line.merchandiseId)
      ? { ok: false, message: NEEDS_ARTWORK }
      : { ok: true };
  };

  try {
    const cartId = await getCartId();

    if (cartId) {
      let existing: Cart | null = null;
      try {
        existing = await addCartLines(cartId, [line]);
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

    const cart = await createCart([line]);
    await setCartId(cart.id);
    return await settle(cart);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Adds a catalogue product. Takes no attributes on purpose — see addLine. A
 * custom-print variant passed here is refused, since it would arrive with no
 * artwork; those go through addCustomUpload.
 */
export async function addItem(
  merchandiseId: string,
  quantity = 1,
): Promise<CartActionResult> {
  return addLine({ merchandiseId, quantity });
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

    revalidatePath("/", "layout");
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
    const cart = await removeCartLines(cartId, [lineId]);

    // Taking the gift out is a choice; don't put it straight back.
    if (before?.lines.nodes.some((line) => line.id === lineId && isGiftLine(line))) {
      await setGiftDeclined(true);
    }

    await reconcileCart(cart);
    revalidatePath("/", "layout");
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
 * still holding a code typed in the cart before codes moved to checkout.
 */
export async function fetchCart() {
  try {
    const cart = await getCart();
    if (!cart) return cart;

    const gifts = cart.lines.nodes.filter(isGiftLine);
    // A held gift with no floor marker (a cart from before the marker) gets
    // one now, before the next added poster is measured without it.
    const giftWrong =
      gifts.length > 1 ||
      (gifts.length === 1 && !qualifiesForGift(cart)) ||
      (gifts.length === 1 &&
        !cart.attributes.some((a) => a.key === GIFT_FLOOR_ATTRIBUTE));
    const managed = new Set(MANAGED_DISCOUNT_CODES);
    const typedCode = cart.discountCodes.some(
      (discount) => !managed.has(discount.code),
    );
    if (artlessCustomLines(cart).length === 0 && !giftWrong && !typedCode) {
      return cart;
    }

    await reconcileCart(cart);
    return await getCart();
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
    return { ok: true, fileId: await createArtworkFile(url.toString()) };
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
  const urls: string[] = [];

  for (const fileId of fileIds) {
    for (;;) {
      const file = await getArtworkFile(fileId);

      if (file.status === "ready") {
        urls.push(file.url);
        break;
      }
      if (file.status === "failed") {
        console.error("Artwork processing failed", fileId, file.message);
        return {
          ok: false,
          message:
            "We couldn't process that image. Try saving it as a JPG and uploading again.",
        };
      }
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

  return { ok: true, urls };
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

/**
 * Step 3: add a custom-print variant to the cart, with the artwork's permanent
 * address attached as a line-item attribute so it travels through to the order.
 * A photo set (Retro Prints, Mini Pocket Prints) carries one photo per print:
 * "Artwork", "Artwork 2" …, the same way the free gift does.
 *
 * The addresses are looked up from the files' ids, never accepted from the
 * browser, and `processing: true` means the form should ask again — see
 * artworkUrls.
 *
 * `variantId` is resolved on the client via `variantForOptions`; Shopify's
 * cart is the price authority regardless of who picked it. It is checked here
 * against the product only for how many photos it needs, so a set of 10 can't
 * reach an order with 5.
 */
export async function addCustomUpload({
  handle,
  variantId,
  photos,
  note,
  quantity = 1,
}: {
  handle: string;
  variantId: string;
  photos: CustomUploadPhoto[];
  note?: string;
  quantity?: number;
}): Promise<CustomUploadResult> {
  if (!variantId) return { ok: false, message: "Pick your options." };
  if (
    !Array.isArray(photos) ||
    photos.length === 0 ||
    photos.some((photo) => !ARTWORK_ID.test(photo?.fileId ?? ""))
  ) {
    return { ok: false, message: BAD_ARTWORK };
  }

  try {
    const config = customProductConfig(handle);
    const product = config ? await getProduct(handle) : null;
    const variant = product?.variants.nodes.find((entry) => entry.id === variantId);
    if (!config || !variant) return { ok: false, message: "Pick your options." };

    const needed = photoCountFor(
      config,
      Object.fromEntries(variant.selectedOptions.map((o) => [o.name, o.value])),
    );
    if (photos.length !== needed) {
      return {
        ok: false,
        message:
          needed === 1
            ? "Upload one image for this print."
            : `Add ${needed} photos, one for each print.`,
      };
    }

    const artwork = await artworkUrls(photos.map((photo) => photo.fileId));
    if (!artwork.ok) return artwork;

    const attributes: Attribute[] = [];
    artwork.urls.forEach((url, index) => {
      attributes.push({ key: numbered(CUSTOM_ART_ATTRIBUTE, index), value: url });

      const crop = photos[index].crop?.trim();
      if (crop) {
        attributes.push({
          key: numbered(CUSTOM_CROP_ATTRIBUTE, index),
          value: crop.slice(0, 200),
        });
      }
    });

    const trimmedNote = note?.trim();
    if (trimmedNote) {
      attributes.push({
        key: CUSTOM_NOTE_ATTRIBUTE,
        value: trimmedNote.slice(0, 500),
      });
    }

    return await addLine({
      merchandiseId: variantId,
      quantity: Math.min(99, Math.max(1, Math.floor(quantity) || 1)),
      attributes,
    });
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
      // Swap the pack inside the gift's own line rather than removing it and
      // letting the reconcile add the new one: a gift kept only because
      // posters were added (giftHeld) needs a gift line to stay held, and
      // would not be added back on what the order pays.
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

    revalidatePath("/", "layout");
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

    const attributes: Attribute[] = [{ key: GIFT_ATTRIBUTE, value: "1" }];
    final.forEach(({ url, crop }, index) => {
      attributes.push({ key: numbered(CUSTOM_ART_ATTRIBUTE, index), value: url });

      const note = crop?.trim();
      if (note) {
        attributes.push({
          key: numbered(CUSTOM_CROP_ATTRIBUTE, index),
          value: note.slice(0, 200),
        });
      }
    });

    await reconcileCart(
      await updateCartLines(cart.id, [{ id: gift.id, attributes }]),
    );
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}
