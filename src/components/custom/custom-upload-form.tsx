"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { useCart } from "@/components/cart/cart-provider";
import { BorderChoice } from "@/components/product/border-choice";
import { giftNeedsPhotos, subtotalAfterBundle } from "@/lib/offers";
import { hasBorderChoice, NO_BORDER, WHITE_BORDER } from "@/lib/poster-border";
import { ArtworkEditor } from "@/components/custom/artwork-editor";
import {
  framePhoto,
  PhotoSetPicker,
  readPhotos,
  releasePhotos,
  toSetPhoto,
  type SetPhoto,
} from "@/components/custom/photo-set-picker";
import {
  createPrintPreview,
  PrintPreview,
} from "@/components/custom/print-preview";
import { CloseIcon, CropIcon, UploadIcon } from "@/components/icons";
import { BuyReassurance } from "@/components/product/buy-reassurance";
import { DeliveryCost } from "@/components/product/delivery-cost";
import { Gallery } from "@/components/product/gallery";
import { QuantityStepper } from "@/components/product/quantity-stepper";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { DEFAULT_EDIT, type ArtworkEdit } from "@/lib/artwork-edit";
import {
  prepareUpload,
  readImage,
  storeArtwork,
  untilProcessed,
  type Picked,
} from "@/lib/artwork-upload";
import { addCustomUpload } from "@/lib/cart-changes";
import { startCheckout } from "@/lib/checkout/start-checkout";
import {
  ACCEPTED_MIME_TYPES,
  checkFile,
  formatBytes,
  MAX_FILE_BYTES,
} from "@/lib/custom-poster";
import {
  describePacks,
  isPhotoSet,
  MAX_POSTER_COPIES,
  MAX_POSTERS,
  MAX_SET_COPIES,
  MAX_SET_PHOTOS,
  PACK_AXIS,
  packLabel,
  packSizesFor,
  packsInWords,
  photoCountFor,
  photoPrintFormatFor,
  planPacks,
  printAspectFor,
  selectionsComplete,
  setSize,
  setValue,
  takesManyImages,
  trimPlan,
  type CustomProductConfig,
} from "@/lib/custom-products";
import { formatMoney } from "@/lib/money";
import type { CustomUploadPack, CustomUploadPhoto } from "@/lib/shopify/actions";
import { trackGaAddToCart } from "@/lib/analytics/google-analytics";
import { trackMetaAddToCart } from "@/lib/analytics/meta-pixel";
import { trackAddToCart } from "@/lib/analytics/shopify";
import {
  variantForOptions,
  type Money,
  type Product,
  type ProductVariant,
} from "@/lib/shopify/types";
import { cn } from "@/lib/cn";
import { HEIC_PICKER_TYPES, withoutHeic } from "@/lib/heic";

type Phase = "idle" | "preparing" | "uploading" | "adding";

/**
 * The upload page for one custom-print product. Renders one button group per
 * Shopify option (Size, and — for Retro Prints and Mini Pocket Prints —
 * Quantity too), resolves the real variant those selections point to via
 * `variantForOptions`, and shows and charges that variant's actual price.
 *
 * This replaces a version that only ever tracked a free-text size label and
 * always added the product's cheapest variant regardless of what was picked
 * — see the comment on `addCustomUpload`.
 */
export function CustomUploadForm({
  product,
  config,
}: {
  product: Product;
  config: CustomProductConfig;
}) {
  const gallery = product.images.nodes;
  // Retro Prints and Mini Pocket Prints come in sets, printed from one photo
  // per print; everything else is one image.
  const isSet = isPhotoSet(config);
  // A Custom Poster can also take several images at once, a poster from each.
  // They are held like a set's photos, in `pack`, while there are any.
  const manyImages = takesManyImages(config);
  const [pack, setPack] = useState<SetPhoto[]>([]);
  const multi = manyImages && pack.length > 0;
  const [progress, setProgress] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [edit, setEdit] = useState<ArtworkEdit>(DEFAULT_EDIT);
  const [preview, setPreview] =
    useState<ReturnType<typeof createPrintPreview>>(null);
  const pickVersion = useRef(0);
  // The last artwork saved to Shopify, and what it was made from. A retry
  // after a slow processing step — or a second "Add to cart" of the very same
  // framing — reuses it instead of sending 20MB up the line again.
  const saved = useRef<{
    signature: string;
    fileId: string;
    crop?: string;
  } | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      config.axes.map((axis) => [axis.name, axis.values[0]?.value ?? ""]),
    ),
  );
  const [note, setNote] = useState("");
  const [noBorder, setNoBorder] = useState(false);
  const [quantity, setQuantity] = useState(1);
  /** Why a pack-size button the customer pressed didn't change the packs. */
  // Kept with the photo count it was about, so it goes once the photos change.
  const [packNotice, setPackNotice] = useState<{ photos: number; text: string } | null>(
    null,
  );
  const [phase, setPhase] = useState<Phase>("idle");
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  /** "Opening image 2 of 4…" while several are read. */
  const [openingText, setOpeningText] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  /** "Add another image": always takes several. */
  const moreRef = useRef<HTMLInputElement>(null);
  // The single image's object URL, once it has become poster 1 of several and
  // must outlive `picked`.
  const handedOver = useRef<string | null>(null);
  const artworkHeading = useRef<HTMLHeadingElement>(null);
  const { refresh, open, openAfterAdd } = useCart();
  const router = useRouter();

  // Drives the sticky mobile bar the same way the regular product page does:
  // it appears only once the real buttons scroll away, so the two are never
  // both on screen fighting for attention.
  const [showSticky, setShowSticky] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = actionsRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => setShowSticky(!entry.isIntersecting),
      { rootMargin: "-72px 0px 0px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // The preview is an object URL; without this it stays allocated for the life
  // of the page every time the customer swaps their image.
  useEffect(() => {
    return () => {
      if (picked && picked.previewUrl !== handedOver.current) {
        URL.revokeObjectURL(picked.previewUrl);
      }
    };
  }, [picked]);

  useEffect(() => {
    if (picked) artworkHeading.current?.focus();
  }, [picked, preview]);

  // The set's photos are object URLs too.
  const latestPack = useRef(pack);
  useEffect(() => {
    latestPack.current = pack;
  }, [pack]);
  useEffect(() => () => releasePhotos(latestPack.current), []);

  async function pick(picked: File | undefined) {
    if (!picked || phase !== "idle") return;
    const version = ++pickVersion.current;
    setArtworkError(null);

    // An iPhone photo (HEIC) becomes a JPEG before anything else sees it.
    setReading(true);
    const file = await withoutHeic(picked);
    if (version !== pickVersion.current) return;
    if (!(file instanceof File)) {
      setReading(false);
      setArtworkError(file.error);
      return;
    }

    const problem = checkFile(file);
    if (problem) {
      setReading(false);
      setArtworkError(problem.message);
      return;
    }

    setReading(true);
    const image = await readImage(file);
    if (version !== pickVersion.current) {
      if (image) URL.revokeObjectURL(image.previewUrl);
      return;
    }
    setReading(false);
    if (!image) {
      setArtworkError("We couldn't read that image. Try a different file.");
      return;
    }

    setPicked(image);
    saved.current = null;
    setEdit(DEFAULT_EDIT);
    setPreview(null);
  }

  /**
   * Files from the upload button, "Change image" or a drop. One image is the
   * usual single print, replacing any there was; several, on a product that
   * takes them, make a poster from each instead.
   */
  function pickFiles(files: File[]) {
    if (files.length === 0) return;
    if (manyImages && files.length > 1) void addPosters(files, false);
    else void pick(files[0]);
  }

  /**
   * Makes a poster from each of `files`. With `keepCurrent` ("Add another
   * image"), the image already chosen keeps its crop and becomes poster 1.
   */
  async function addPosters(files: File[], keepCurrent: boolean) {
    if (phase !== "idle" || reading) return;
    const version = ++pickVersion.current;
    setArtworkError(null);

    const keep = keepCurrent ? picked : null;
    const room = MAX_POSTERS - (keep ? 1 : 0);
    setReading(true);
    const { added, problem } = await readPhotos(
      files.slice(0, room),
      printRatio,
      setOpeningText,
      "image",
    );
    setReading(false);
    setOpeningText(null);
    if (version !== pickVersion.current) {
      releasePhotos(added);
      return;
    }

    const overflow =
      files.length > room
        ? `Only the first ${room} image${room === 1 ? " was" : "s were"} added: we can take ${MAX_POSTERS} posters at once. Add these to your cart, then come back for the rest.`
        : null;
    setArtworkError([overflow, problem].filter(Boolean).join(" ") || null);
    if (added.length === 0) return;

    if (!keep && added.length === 1) {
      // Only one of them could be used: that is the usual single print.
      setPicked(added[0]);
      saved.current = null;
      setEdit(DEFAULT_EDIT);
      setPreview(null);
      return;
    }

    if (keep) handedOver.current = keep.previewUrl;
    const first = keep ? [toSetPhoto(keep, printRatio, edit)] : [];
    setPicked(null);
    saved.current = null;
    setEdit(DEFAULT_EDIT);
    setPreview(null);
    setPack([...first, ...added]);
  }

  function clear() {
    pickVersion.current++;
    setReading(false);
    saved.current = null;
    setPicked(null);
    setEdit(DEFAULT_EDIT);
    setPreview(null);
    setError(null);
    setArtworkError(null);
    releasePhotos(pack);
    setPack([]);
    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const currencyCode = product.priceRange.minVariantPrice.currencyCode;
  const money = (amount: number): Money => ({ amount: String(amount), currencyCode });

  // A photo set's packs, at the selected size: each size that is on sale,
  // with its real variant and price.
  const sizeSelection = config.sizingAxis ? selections[config.sizingAxis] : undefined;
  const packVariants = useMemo(() => {
    const found = new Map<number, ProductVariant>();
    if (!isSet) return found;
    for (const size of packSizesFor(config)) {
      const entry = variantForOptions(product, {
        ...(config.sizingAxis && sizeSelection ? { [config.sizingAxis]: sizeSelection } : {}),
        [PACK_AXIS]: setValue(size),
      });
      if (entry?.availableForSale) found.set(size, entry);
    }
    return found;
  }, [isSet, config, product, sizeSelection]);

  // The pack size picked is where the photos start; more photos than it holds
  // make the cheapest packs that take them all (planPacks).
  const chosenSize = photoCountFor(config, selections);
  const packOptions = [...packVariants].map(([size, entry]) => ({
    size,
    price: Number(entry.price.amount),
  }));
  const plan = isSet ? planPacks(Math.max(pack.length, chosenSize), packOptions) : null;
  const packPlan = plan?.packs ?? [];
  const singlePack = packPlan.length === 1 ? packPlan[0] : null;
  const trim = isSet && pack.length > chosenSize ? trimPlan(pack.length, packOptions) : null;

  const variant = isSet
    ? singlePack !== null
      ? (packVariants.get(singlePack) ?? null)
      : null
    : variantForOptions(product, selections);
  const displayPrice = isSet
    ? plan
      ? money(plan.cost)
      : product.priceRange.minVariantPrice
    : (variant?.price ?? product.priceRange.minVariantPrice);
  // Lines this add makes: one per poster for several posters; a set's packs
  // are already in its price.
  const posterCount = multi ? pack.length : 1;
  const orderTotal = money(Number(displayPrice.amount) * posterCount * quantity);
  const photoPrint = photoPrintFormatFor(config, selections);
  const printAspect = printAspectFor(config, selections);
  const printRatio = printAspect
    ? printAspect.width / printAspect.height
    : 4 / 5;

  const photoCount = plan?.capacity ?? chosenSize;
  const missingPhotos = Math.max(0, photoCount - pack.length);

  const busy = phase !== "idle";
  const artworkReady = isSet
    ? pack.length > 0 && missingPhotos === 0
    : multi
      ? !reading
      : Boolean(!reading && picked && preview);
  const ready = Boolean(
    artworkReady &&
      (isSet ? packPlan.length > 0 : variant) &&
      selectionsComplete(config, selections),
  );

  // What the photos add up to, said once whenever it changes.
  const lastPack = packPlan.length > 1 ? packPlan.length : null;
  const packStatus = !isSet || !plan || pack.length === 0 || missingPhotos === 0
    ? null
    : lastPack
      ? `Pack ${lastPack} needs ${missingPhotos} more photo${missingPhotos === 1 ? "" : "s"}.${
          trim ? ` Or remove ${trim.remove} to order just ${packsInWords(trim.plan.packs)}.` : ""
        }`
      : singlePack !== null && singlePack !== chosenSize && pack.length > chosenSize
        ? `${pack.length} photos won't fit a ${packLabel(chosenSize)}, so this is now a ${packLabel(singlePack)}. Add ${missingPhotos} more${
            trim ? `, or remove ${trim.remove} to keep ${packsInWords(trim.plan.packs)}` : ""
          }.`
        : null;
  const visibleSticky = ready && showSticky;

  function confirmCrop() {
    if (!picked) return;
    const result = createPrintPreview(picked.image, picked, edit, printRatio);
    setPreview(result);
    setArtworkError(
      result
        ? null
        : "We couldn't render your preview. Try a smaller copy of your image.",
    );
  }

  /**
   * Gets the artwork into Shopify as a permanent file and returns its id —
   * or reuses the one from a moment ago if nothing about it has changed.
   */
  async function saveArtwork(
    image: Picked,
  ): Promise<{ fileId: string; crop?: string } | { error: string }> {
    const signature = [
      image.file.name,
      image.file.size,
      image.file.lastModified,
      JSON.stringify(edit),
      printRatio,
    ].join("|");

    if (saved.current?.signature === signature) return saved.current;

    setPhase("preparing");
    const upload = await prepareUpload(image, edit, printRatio);
    if ("error" in upload) return upload;

    setPhase("uploading");
    const stored = await storeArtwork(upload.file, product.handle);
    if ("error" in stored) return stored;

    saved.current = { signature, fileId: stored.fileId, crop: upload.crop };
    return saved.current;
  }

  /**
   * Uploads every photo of a set, in print order. A photo already uploaded
   * with this exact framing (an earlier attempt that failed further on) is
   * not sent again.
   */
  async function savePack(): Promise<CustomUploadPhoto[] | { error: string }> {
    const noun = multi ? "poster" : "photo";
    const Noun = multi ? "Poster" : "Photo";
    const sent: CustomUploadPhoto[] = [];

    for (const [index, photo] of pack.entries()) {
      const signature = `${JSON.stringify(photo.edit)}|${printRatio}`;
      if (photo.saved?.signature === signature) {
        sent.push({ fileId: photo.saved.fileId, crop: photo.saved.crop });
        continue;
      }

      setPhase("uploading");
      setProgress(`Uploading ${noun} ${index + 1} of ${pack.length}…`);

      const upload = await prepareUpload(photo, photo.edit, printRatio);
      if ("error" in upload)
        return { error: `${Noun} ${index + 1}: ${upload.error}` };

      const stored = await storeArtwork(upload.file, product.handle);
      if ("error" in stored)
        return { error: `${Noun} ${index + 1}: ${stored.error}` };

      const result = { signature, fileId: stored.fileId, crop: upload.crop };
      setPack((list) =>
        list.map((entry) =>
          entry.key === photo.key ? { ...entry, saved: result } : entry,
        ),
      );
      sent.push({ fileId: result.fileId, crop: result.crop });
    }

    return sent;
  }

  /**
   * Unlike a catalogue product, there is no cart line to add to until the
   * artwork has actually finished uploading — so "Buy now" here means upload
   * first, then go straight to checkout, rather than the one-step addItem
   * the regular AddToCart button gets to do.
   */
  async function submit(then: "drawer" | "checkout", trigger: HTMLButtonElement) {
    if (!ready || busy) return;

    setError(null);
    if (then === "checkout") setBuying(true);

    const fail = (message: string) => {
      setError(message);
      setPhase("idle");
      setProgress(null);
      setBuying(false);
    };

    // Fixed now: the controls are locked until this finishes.
    const packSizes = packPlan;
    const packVariantList = packSizes.map((size) => packVariants.get(size) ?? null);
    const unavailable = "This pack isn't available right now. Pick another size.";
    // What analytics counts: each pack's variant, or the poster size once per poster.
    const bought = isSet
      ? packVariantList
      : Array.from({ length: multi ? pack.length : 1 }, () => variant);

    try {
      const packs: CustomUploadPack[] = [];
      if (isSet) {
        if (packSizes.length === 0 || packVariantList.some((entry) => !entry)) {
          return fail(unavailable);
        }
        const uploaded = await savePack();
        if ("error" in uploaded) return fail(uploaded.error);

        // The photos fill the packs in order, as the page shows them.
        let from = 0;
        packSizes.forEach((size, index) => {
          packs.push({
            variantId: packVariantList[index]!.id,
            photos: uploaded.slice(from, from + size),
          });
          from += size;
        });
      } else if (multi) {
        if (!variant) return fail("Pick your options.");
        const uploaded = await savePack();
        if ("error" in uploaded) return fail(uploaded.error);
        // A line per poster, all at the size picked.
        for (const photo of uploaded) packs.push({ variantId: variant.id, photos: [photo] });
      } else {
        if (!variant) return fail("Pick your options.");
        if (!picked) return fail("Upload an image to continue.");
        const artwork = await saveArtwork(picked);
        if ("error" in artwork) return fail(artwork.error);
        packs.push({
          variantId: variant.id,
          photos: [{ fileId: artwork.fileId, crop: artwork.crop }],
        });
      }

      setPhase("adding");
      setProgress(null);

      const result = await untilProcessed(() =>
        addCustomUpload({ handle: product.handle, packs, note, quantity, noBorder }),
      );

      if (!result.ok) return fail(result.message);
      // In the cart now; the next order starts from one copy again.
      setQuantity(1);

      const cart = then === "drawer"
        ? await openAfterAdd({
            trigger,
            imageUrl: isSet || multi ? pack[0]?.preview ?? pack[0]?.previewUrl : preview?.src,
          })
        : await refresh();

      if (cart) {
        // One event per variant, counting every copy of every pack of it.
        const added = new Map<string, { variant: ProductVariant; count: number }>();
        for (const entry of bought) {
          if (!entry) continue;
          const seen = added.get(entry.id);
          added.set(entry.id, { variant: entry, count: (seen?.count ?? 0) + quantity });
        }
        for (const { variant: entry, count } of added.values()) {
          trackAddToCart(cart, product, entry, count);
          trackMetaAddToCart(product, entry, count);
          trackGaAddToCart(product, entry, count);
        }
      }

      // An order that has just earned the free prints stops at the cart, where
      // their photos are added, rather than going straight past them.
      const giftFirst = then === "checkout" && giftNeedsPhotos(cart) !== null;

      if (then === "checkout" && !giftFirst) {
        if (cart?.checkoutUrl) {
          const outcome = await startCheckout(cart);
          if (outcome.via !== "shopify") {
            // The overlay opens over this page, and the poster is already in
            // the cart. Left as it was, a shopper who closed the overlay and
            // tapped "Buy now" again would add the same print a second time.
            router.refresh();
            clear();
            setBuying(false);
            setPhase("idle");
          }
          return;
        }
        setError("Could not start checkout. Please try again.");
        setPhase("idle");
        setBuying(false);
        return;
      }

      router.refresh();
      clear();
      setPhase("idle");
      setBuying(false);
      if (giftFirst) open();
    } catch (uploadError) {
      console.error(uploadError);
      setError(
        "The upload didn't finish. Check your connection and try again.",
      );
      setPhase("idle");
      setProgress(null);
      setBuying(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
        <section
          aria-labelledby="custom-gallery-title"
          className="min-w-0 lg:sticky lg:top-24 lg:self-start"
        >
          <h2
            id="custom-gallery-title"
            className="mb-3 text-sm font-semibold text-ink-950"
          >
            Product gallery
          </h2>
          <Gallery
            images={gallery}
            title={config.label}
            sticky={false}
            compactThumbnails
          />
        </section>

        <div className="min-w-0 lg:py-4">
          <p className="text-xs font-semibold tracking-[0.18em] text-ink-500 uppercase">
            Custom
          </p>

          <h1 className="mt-3 font-display text-4xl text-ink-950 sm:text-5xl">
            {config.label}
          </h1>
          <p className="mt-2 text-ink-600">{config.tagline}</p>
          {config.fixedPhotoPrint ? (
            <p className="mt-3 text-sm text-ink-700">
              <span className="font-semibold text-ink-950">Print size</span>{" "}
              {config.fixedPhotoPrint.label} ({config.fixedPhotoPrint.widthMm} ×{" "}
              {config.fixedPhotoPrint.heightMm} mm)
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Price
              price={displayPrice}
              showDiscount={false}
              className="text-xl"
            />
            {isSet && packPlan.length > 1 ? (
              <span className="text-sm text-ink-500">
                for {describePacks(packPlan)}
              </span>
            ) : multi && pack.length > 1 ? (
              <span className="text-sm text-ink-500">each</span>
            ) : null}
          </div>
          <DeliveryCost
            className="mt-2"
            subtotal={subtotalAfterBundle(product, Number(displayPrice.amount), Math.max(1, posterCount) * quantity)}
            currencyCode={displayPrice.currencyCode}
          />

          {config.axes.map((axis) => {
            // A photo set's pack size is shown as "Pack of 10" with its price,
            // and follows the packs the photos make (see planPacks).
            const packAxis = isSet && axis.name === PACK_AXIS;
            const notice =
              packAxis && packNotice?.photos === pack.length ? packNotice.text : null;

            return (
              <fieldset key={axis.name} className="mt-8" disabled={busy}>
                <legend className="text-sm font-medium text-ink-900">
                  {packAxis ? "Pack size" : axis.name}
                </legend>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {axis.values.map((entry) => {
                    const size = packAxis ? setSize(entry.value) : null;
                    const packVariant = size !== null ? packVariants.get(size) : undefined;
                    const soldOut = packAxis && !packVariant;
                    const selected = packAxis
                      ? size !== null && size === singlePack
                      : selections[axis.name] === entry.value;

                    return (
                      <button
                        key={entry.value}
                        type="button"
                        disabled={soldOut}
                        onClick={() => {
                          if (packAxis) {
                            setSelections((previous) => ({
                              ...previous,
                              [axis.name]: entry.value,
                            }));
                            setPackNotice(
                              size !== null && pack.length > size
                                ? {
                                    photos: pack.length,
                                    text: `A ${packLabel(size)} holds ${size} photos. Remove ${pack.length - size} to switch to it.`,
                                  }
                                : null,
                            );
                            return;
                          }
                          if (selected) return;
                          if (axis.name === config.sizingAxis) {
                            setPreview(null);
                            // The set's thumbnails are redrawn in the new shape.
                            const aspect = printAspectFor(config, {
                              ...selections,
                              [axis.name]: entry.value,
                            });
                            if (aspect) {
                              const ratio = aspect.width / aspect.height;
                              setPack((list) =>
                                list.map((photo) => framePhoto(photo, ratio)),
                              );
                            }
                          }
                          setSelections((previous) => ({
                            ...previous,
                            [axis.name]: entry.value,
                          }));
                        }}
                        aria-pressed={selected}
                        className={cn(
                          "rounded-card border px-3 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                          selected
                            ? "border-brand-500 bg-brand-50"
                            : "border-ink-200 bg-white hover:border-ink-300",
                        )}
                      >
                        <span className="block font-medium text-ink-950">
                          {size !== null ? packLabel(size) : entry.value}
                        </span>
                        {packAxis ? (
                          <span className="mt-0.5 block text-xs text-ink-500">
                            {packVariant ? formatMoney(packVariant.price) : "Sold out"}
                          </span>
                        ) : entry.detail ? (
                          <span className="mt-0.5 block text-xs text-ink-500">
                            {entry.detail}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {packAxis && packPlan.length > 1 ? (
                  <p className="mt-3 text-sm text-ink-700">
                    Your {pack.length} photos make{" "}
                    <span className="font-medium text-ink-950">
                      {packsInWords(packPlan)}
                    </span>
                    .
                  </p>
                ) : null}
                {notice ? (
                  <p role="status" className="mt-3 text-sm text-ink-700">
                    {notice}
                  </p>
                ) : null}
              </fieldset>
            );
          })}

          {hasBorderChoice(product) ? (
            <BorderChoice
              noBorder={noBorder}
              onChange={setNoBorder}
              disabled={busy}
              className="mt-8"
              optionClassName={(selected) =>
                selected
                  ? "border-brand-500 bg-brand-50 text-ink-950"
                  : "border-ink-200 bg-white text-ink-950 hover:border-ink-300"
              }
            />
          ) : null}

          <section
            aria-labelledby="artwork-title"
            className="mt-8 space-y-4 rounded-card border border-ink-200 bg-paper p-3 sm:p-5"
          >
            {isSet ? (
              <>
                <h2 id="artwork-title" className="font-semibold text-ink-950">
                  Add your photos{" "}
                  <span className="font-normal text-ink-500">
                    ({pack.length} of {photoCount})
                  </span>
                </h2>
                {plan ? (
                  <PhotoSetPicker
                    photos={pack}
                    setPhotos={setPack}
                    packs={packPlan}
                    max={MAX_SET_PHOTOS}
                    ratio={printRatio}
                    format={photoPrint}
                    disabled={busy}
                  />
                ) : (
                  <p className="text-sm text-ink-700">
                    This size is sold out right now. Pick another size, or check
                    back soon.
                  </p>
                )}
                <p aria-live="polite" className="text-sm font-medium text-ink-800 empty:hidden">
                  {packStatus}
                </p>
              </>
            ) : (
              <>
                <input
                  ref={inputRef}
                  aria-label="Choose artwork file"
                  type="file"
                  multiple={manyImages}
                  accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
                  className="hidden"
                  disabled={busy}
                  onChange={(event) => {
                    pickFiles([...(event.currentTarget.files ?? [])]);
                    event.currentTarget.value = "";
                  }}
                />
                {manyImages ? (
                  <input
                    ref={moreRef}
                    aria-label="Add more images, a poster from each"
                    type="file"
                    multiple
                    accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
                    className="hidden"
                    disabled={busy}
                    onChange={(event) => {
                      const files = [...(event.currentTarget.files ?? [])];
                      event.currentTarget.value = "";
                      if (files.length > 0) void addPosters(files, true);
                    }}
                  />
                ) : null}

                {multi ? (
                  <>
                    <h2 id="artwork-title" className="font-semibold text-ink-950">
                      Your posters{" "}
                      <span className="font-normal text-ink-500">({pack.length})</span>
                    </h2>
                    <PhotoSetPicker
                      photos={pack}
                      setPhotos={setPack}
                      max={MAX_POSTERS}
                      ratio={printRatio}
                      unit="poster"
                      panels={config.splitPanels}
                      sizeLabel={config.sizingAxis ? selections[config.sizingAxis] : ""}
                      disabled={busy}
                    />
                  </>
                ) : (
                <>
                <div>
                  <h2
                    id="artwork-title"
                    ref={artworkHeading}
                    tabIndex={-1}
                    className="scroll-mt-24 font-semibold text-ink-950 focus:outline-none"
                  >
                    {preview
                      ? "Your preview"
                      : picked
                        ? "Crop your artwork"
                        : "Upload your artwork"}
                  </h2>
                </div>

                {picked ? (
                  <>
                    {preview ? (
                      <PrintPreview
                        preview={preview}
                        kind={config.kind}
                        ratio={printRatio}
                        panels={config.splitPanels}
                        photoPrint={photoPrint}
                        noBorder={noBorder}
                      />
                    ) : (
                      <ArtworkEditor
                        image={picked.image}
                        imageUrl={picked.previewUrl}
                        size={picked}
                        sizeLabel={
                          photoPrint?.label ??
                          (config.sizingAxis
                            ? selections[config.sizingAxis]
                            : "")
                        }
                        edit={edit}
                        setEdit={setEdit}
                        ratio={printRatio}
                        panels={config.splitPanels}
                        photoPrint={photoPrint}
                        onConfirm={confirmCrop}
                      />
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-4">
                      <p
                        className="w-full truncate text-xs text-ink-600"
                        title={picked.file.name}
                        data-clarity-mask="true"
                      >
                        {picked.file.name}
                      </p>
                      {preview ? (
                        <button
                          type="button"
                          onClick={() => setPreview(null)}
                          disabled={busy}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink-200 bg-white px-3 text-sm font-medium text-ink-950 hover:border-ink-500 disabled:opacity-50"
                        >
                          <CropIcon className="hidden size-4 min-[360px]:block" />
                          Edit crop
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        disabled={busy || reading}
                        className="min-h-11 text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-brand-700 disabled:opacity-50"
                      >
                        Change image
                      </button>
                      {manyImages ? (
                        <button
                          type="button"
                          onClick={() => moreRef.current?.click()}
                          disabled={busy || reading}
                          className="min-h-11 text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-brand-700 disabled:opacity-50"
                        >
                          Add another image
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={clear}
                        disabled={busy}
                        className="ml-auto grid size-11 shrink-0 place-items-center rounded-full text-ink-600 hover:bg-ink-100 disabled:opacity-50"
                        aria-label="Remove image"
                      >
                        <CloseIcon className="size-4" />
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragging(false);
                      pickFiles([...(event.dataTransfer.files ?? [])]);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-card border-2 border-dashed px-4 py-4 text-left transition-colors sm:px-5",
                      dragging
                        ? "border-brand-400 bg-brand-50"
                        : "border-ink-200 bg-ink-100 hover:border-brand-400 hover:bg-brand-50/40",
                    )}
                  >
                    <span className="pointer-events-none grid size-11 shrink-0 place-items-center rounded-full bg-white text-brand-600 shadow-card">
                      <UploadIcon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="pointer-events-none min-w-0">
                      <span className="block text-sm font-medium text-ink-900">
                        {manyImages ? "Choose images" : "Choose an image"}
                      </span>
                      <span className="mt-1 block text-xs text-ink-600">
                        {manyImages ? (
                          <>
                            One image, or several for a poster each. JPG, PNG,
                            WebP or HEIC, up to {formatBytes(MAX_FILE_BYTES)} each
                          </>
                        ) : (
                          <>
                            Drag and drop a JPG, PNG, WebP or HEIC up to{" "}
                            {formatBytes(MAX_FILE_BYTES)}
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                )}
                </>
                )}

                {reading ? (
                  <p role="status" className="text-sm text-ink-600">
                    {openingText ?? "Opening image…"}
                  </p>
                ) : null}
                {artworkError ? (
                  <p
                    role="alert"
                    className="text-sm font-medium text-brand-700"
                  >
                    {artworkError}
                  </p>
                ) : null}
              </>
            )}
          </section>

          <div className="mt-8">
            <label
              htmlFor="custom-note"
              className="text-sm font-medium text-ink-900"
            >
              Anything we should know?{" "}
              <span className="font-normal text-ink-500">(optional)</span>
            </label>
            <textarea
              id="custom-note"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={busy}
              maxLength={500}
              placeholder="Add any special instructions for your order."
              className="mt-2 w-full rounded-card border border-ink-200 bg-white px-4 py-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="mt-8">
            {isSet || multi ? (
              <p className="mb-2 text-sm font-medium text-ink-900">
                Copies{" "}
                <span className="font-normal text-ink-500">
                  {isSet ? "of every print" : "of each poster"}
                </span>
              </p>
            ) : null}
            <div className="flex items-center gap-3">
              <QuantityStepper
                value={quantity}
                onChange={setQuantity}
                disabled={busy}
                max={isSet ? MAX_SET_COPIES : MAX_POSTER_COPIES}
                label={
                  isSet ? "Copies of every print" : multi ? "Copies of each poster" : undefined
                }
              />
              <p className="flex items-center gap-1.5 text-sm text-ink-600">
                <span className="size-1.5 rounded-full bg-success" />
                Printed to order
              </p>
            </div>
          </div>

          {multi && variant ? (
            <div className="mt-4 rounded-card border border-ink-200 bg-white p-4 text-sm">
              <p className="font-medium text-ink-950">Your order</p>
              <ul className="mt-2 space-y-1.5 text-ink-700">
                <li className="flex justify-between gap-3">
                  <span>
                    {pack.length} {config.splitPanels ? "split poster" : "poster"}
                    {pack.length === 1 ? "" : "s"}
                    {sizeSelection ? (
                      <span className="text-ink-500"> · {sizeSelection}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {pack.length} × {formatMoney(variant.price)}
                  </span>
                </li>
                {quantity > 1 ? (
                  <li className="flex justify-between gap-3">
                    <span>Copies of each poster</span>
                    <span className="shrink-0 tabular-nums">× {quantity}</span>
                  </li>
                ) : null}
              </ul>
              <p className="mt-3 flex justify-between gap-3 border-t border-ink-100 pt-3 font-semibold text-ink-950">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(orderTotal)}</span>
              </p>
            </div>
          ) : null}

          {isSet && plan && (packPlan.length > 1 || quantity > 1) ? (
            <div className="mt-4 rounded-card border border-ink-200 bg-white p-4 text-sm">
              <p className="font-medium text-ink-950">Your order</p>
              <ul className="mt-2 space-y-1.5 text-ink-700">
                {packPlan.map((size, index) => (
                  <li key={index} className="flex justify-between gap-3">
                    <span>
                      {packPlan.length > 1 ? `Pack ${index + 1} · ` : ""}
                      {packLabel(size)}
                      {photoPrint ? (
                        <span className="text-ink-500"> · {photoPrint.label}</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatMoney(packVariants.get(size)?.price ?? money(0))}
                    </span>
                  </li>
                ))}
                {quantity > 1 ? (
                  <li className="flex justify-between gap-3">
                    <span>Copies of every print</span>
                    <span className="shrink-0 tabular-nums">× {quantity}</span>
                  </li>
                ) : null}
              </ul>
              <p className="mt-3 flex justify-between gap-3 border-t border-ink-100 pt-3 font-semibold text-ink-950">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(orderTotal)}</span>
              </p>
            </div>
          ) : null}

          {/* Same order and emphasis as the product page: primary "Add to
              cart" on the left, "Buy now" second. These were reversed here,
              so a shopper moving between a catalogue poster and a custom one
              had the two buttons swap places mid-session. */}
          <div
            ref={actionsRef}
            className="mt-4 flex flex-col gap-3 sm:flex-row"
          >
            <Button
              size="lg"
              className="flex-1"
              disabled={!ready || busy}
              onClick={(event) => submit("drawer", event.currentTarget)}
            >
              {!buying && phase === "preparing"
                ? "Preparing your artwork…"
                : !buying && phase === "uploading"
                  ? (progress ?? "Uploading your artwork…")
                  : !buying && phase === "adding"
                    ? "Adding to cart…"
                    : ready
                      ? "Add to cart"
                      : isSet
                        ? !plan
                          ? "Sold out"
                          : pack.length === 0
                            ? `Add ${photoCount} photos to continue`
                            : `Add ${missingPhotos} more photo${missingPhotos === 1 ? "" : "s"} to continue`
                        : reading
                          ? "Opening your image…"
                          : picked
                            ? "Confirm your crop to continue"
                            : "Upload an image to continue"}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="flex-1"
              disabled={!ready || busy}
              onClick={(event) => submit("checkout", event.currentTarget)}
            >
              {buying
                ? phase === "preparing"
                  ? "Preparing your artwork…"
                  : phase === "uploading"
                    ? (progress ?? "Uploading your artwork…")
                    : "Starting checkout…"
                : "Buy now"}
            </Button>
          </div>

          {error ? (
            <p role="alert" className="mt-3 text-sm font-medium text-brand-700">
              {error}
            </p>
          ) : null}

          {/* Same reassurance block the regular product page shows under its
              buy button — delivery estimate, size guide, payment marks. */}
          <BuyReassurance showSizeGuide={config.kind === "poster"} />

          <p className="mt-6 text-xs text-ink-500 text-pretty">
            We only use your {isSet ? "photos" : multi ? "images" : "image"} to print
            your order.{isSet || multi ? " They aren't" : " It isn't"} shared, and we
            don&apos;t sell prints of {isSet || multi ? "them" : "it"} to anyone else.
          </p>
        </div>
      </div>

      {/* Mirrors AddToCart's sticky mobile bar exactly, so scrolling a custom
          order feels identical to scrolling any other product page. */}
      <div
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-paper/95 backdrop-blur-md transition-transform duration-300 ease-out-soft sm:hidden",
          visibleSticky ? "translate-y-0" : "translate-y-full",
        )}
        aria-hidden={!visibleSticky}
        inert={!visibleSticky}
      >
        <div className="flex items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-ink-600">
              {[
                sizeSelection,
                hasBorderChoice(product) ? (noBorder ? NO_BORDER : WHITE_BORDER) : null,
              ].filter(Boolean).join(" · ") || config.label}
            </p>
            <Price
              price={isSet || multi ? orderTotal : displayPrice}
              showDiscount={false}
              className="mt-0.5"
            />
          </div>
          <Button
            size="lg"
            className="shrink-0 px-7"
            disabled={!ready || busy}
            onClick={(event) => submit("drawer", event.currentTarget)}
          >
            {busy ? "Working…" : "Add to cart"}
          </Button>
        </div>
      </div>
    </>
  );
}
