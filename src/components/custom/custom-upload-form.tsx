"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useCart } from "@/components/cart/cart-provider";
import { giftNeedsPhotos } from "@/lib/offers";
import { ArtworkEditor } from "@/components/custom/artwork-editor";
import {
  framePhoto,
  PhotoSetPicker,
  releasePhotos,
  type SetPhoto,
} from "@/components/custom/photo-set-picker";
import {
  createPrintPreview,
  PrintPreview,
} from "@/components/custom/print-preview";
import { CloseIcon, CropIcon, UploadIcon } from "@/components/icons";
import { BuyReassurance } from "@/components/product/buy-reassurance";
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
import { startCheckout } from "@/lib/checkout/start-checkout";
import {
  ACCEPTED_MIME_TYPES,
  checkFile,
  formatBytes,
  MAX_FILE_BYTES,
} from "@/lib/custom-poster";
import {
  photoCountFor,
  photoPrintFormatFor,
  printAspectFor,
  selectionsComplete,
  type CustomProductConfig,
} from "@/lib/custom-products";
import { addCustomUpload, type CustomUploadPhoto } from "@/lib/shopify/actions";
import { trackGaAddToCart } from "@/lib/analytics/google-analytics";
import { trackMetaAddToCart } from "@/lib/analytics/meta-pixel";
import { trackAddToCart } from "@/lib/analytics/shopify";
import { variantForOptions, type Product } from "@/lib/shopify/types";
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
  const isSet = config.kind === "retro" || config.kind === "mini";
  const [pack, setPack] = useState<SetPhoto[]>([]);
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
  const [quantity, setQuantity] = useState(1);
  const [phase, setPhase] = useState<Phase>("idle");
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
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
      if (picked) URL.revokeObjectURL(picked.previewUrl);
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

  const variant = variantForOptions(product, selections);
  const displayPrice = variant?.price ?? product.priceRange.minVariantPrice;
  const photoPrint = photoPrintFormatFor(config, selections);
  const printAspect = printAspectFor(config, selections);
  const printRatio = printAspect
    ? printAspect.width / printAspect.height
    : 4 / 5;

  const photoCount = photoCountFor(config, selections);
  const missingPhotos = Math.max(0, photoCount - pack.length);
  const extraPhotos = Math.max(0, pack.length - photoCount);

  const busy = phase !== "idle";
  const artworkReady = isSet
    ? pack.length === photoCount
    : Boolean(!reading && picked && preview);
  const ready = Boolean(
    artworkReady && variant && selectionsComplete(config, selections),
  );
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
    const sent: CustomUploadPhoto[] = [];

    for (const [index, photo] of pack.entries()) {
      const signature = `${JSON.stringify(photo.edit)}|${printRatio}`;
      if (photo.saved?.signature === signature) {
        sent.push({ fileId: photo.saved.fileId, crop: photo.saved.crop });
        continue;
      }

      setPhase("uploading");
      setProgress(`Uploading photo ${index + 1} of ${pack.length}…`);

      const upload = await prepareUpload(photo, photo.edit, printRatio);
      if ("error" in upload)
        return { error: `Photo ${index + 1}: ${upload.error}` };

      const stored = await storeArtwork(upload.file, product.handle);
      if ("error" in stored)
        return { error: `Photo ${index + 1}: ${stored.error}` };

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
    if (!variant || !ready || busy) return;

    setError(null);
    if (then === "checkout") setBuying(true);

    const fail = (message: string) => {
      setError(message);
      setPhase("idle");
      setProgress(null);
      setBuying(false);
    };

    try {
      let photos: CustomUploadPhoto[];
      if (isSet) {
        const uploaded = await savePack();
        if ("error" in uploaded) return fail(uploaded.error);
        photos = uploaded;
      } else {
        if (!picked) return fail("Upload an image to continue.");
        const artwork = await saveArtwork(picked);
        if ("error" in artwork) return fail(artwork.error);
        photos = [{ fileId: artwork.fileId, crop: artwork.crop }];
      }

      setPhase("adding");
      setProgress(null);

      const result = await untilProcessed(() =>
        addCustomUpload({
          handle: product.handle,
          variantId: variant.id,
          photos,
          note,
          // A set's own option is its quantity.
          quantity: isSet ? 1 : quantity,
        }),
      );

      if (!result.ok) return fail(result.message);

      const cart = then === "drawer"
        ? await openAfterAdd({
            trigger,
            imageUrl: isSet ? pack[0]?.preview ?? pack[0]?.previewUrl : preview?.src,
          })
        : await refresh();

      if (cart) {
        const added = isSet ? 1 : quantity;
        trackAddToCart(cart, product, variant, added);
        trackMetaAddToCart(product, variant, added);
        trackGaAddToCart(product, variant, added);
      }

      // An order that has just earned the free prints stops at the cart, where
      // their photos are added, rather than going straight past them.
      const giftFirst = then === "checkout" && giftNeedsPhotos(cart) !== null;

      if (then === "checkout" && !giftFirst) {
        if (cart?.checkoutUrl) {
          // Fastrr or Shopify — startCheckout owns that decision.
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
          </div>
          <p className="mt-1 text-sm text-ink-500">
            Shipping calculated at checkout.
          </p>

          {config.axes.map((axis) => (
            <fieldset key={axis.name} className="mt-8" disabled={busy}>
              <legend className="text-sm font-medium text-ink-900">
                {axis.name}
              </legend>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {axis.values.map((entry) => {
                  const selected = selections[axis.name] === entry.value;
                  return (
                    <button
                      key={entry.value}
                      type="button"
                      onClick={() => {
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
                        "rounded-card border px-3 py-3 text-left transition-colors",
                        selected
                          ? "border-brand-500 bg-brand-50"
                          : "border-ink-200 bg-white hover:border-ink-300",
                      )}
                    >
                      <span className="block font-medium text-ink-950">
                        {entry.value}
                      </span>
                      {entry.detail ? (
                        <span className="mt-0.5 block text-xs text-ink-500">
                          {entry.detail}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}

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
                <PhotoSetPicker
                  photos={pack}
                  setPhotos={setPack}
                  count={photoCount}
                  ratio={printRatio}
                  format={photoPrint}
                  disabled={busy}
                />
              </>
            ) : (
              <>
                <input
                  ref={inputRef}
                  aria-label="Choose artwork file"
                  type="file"
                  accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
                  className="hidden"
                  disabled={busy}
                  onChange={(event) => {
                    pick(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />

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
                        disabled={busy}
                        className="min-h-11 text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-brand-700 disabled:opacity-50"
                      >
                        Change image
                      </button>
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
                      pick(event.dataTransfer.files?.[0]);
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
                        Choose an image
                      </span>
                      <span className="mt-1 block text-xs text-ink-600">
                        Drag and drop a JPG, PNG, WebP or HEIC up to{" "}
                        {formatBytes(MAX_FILE_BYTES)}
                      </span>
                    </span>
                  </button>
                )}

                {reading ? (
                  <p role="status" className="text-sm text-ink-600">
                    Opening image…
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

          <div className="mt-8 flex items-center gap-3">
            {isSet ? null : (
              <QuantityStepper
                value={quantity}
                onChange={setQuantity}
                disabled={busy}
              />
            )}
            <p className="flex items-center gap-1.5 text-sm text-ink-600">
              <span className="size-1.5 rounded-full bg-success" />
              Printed to order
            </p>
          </div>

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
                        ? extraPhotos > 0
                          ? `Remove ${extraPhotos} photo${extraPhotos === 1 ? "" : "s"} to continue`
                          : pack.length === 0
                            ? `Add ${photoCount} photos to continue`
                            : `Add ${missingPhotos} more photo${missingPhotos === 1 ? "" : "s"} to continue`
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
            We only use your {isSet ? "photos" : "image"} to print your order.
            {isSet ? " They aren't" : " It isn't"} shared, and we don&apos;t
            sell prints of {isSet ? "them" : "it"} to anyone else.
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
            <p className="truncate text-xs text-ink-600">{config.label}</p>
            <Price
              price={displayPrice}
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
