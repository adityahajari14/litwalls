"use client";

import { useEffect, useRef, useState } from "react";

import { useCart } from "@/components/cart/cart-provider";
import { ArtworkEditor } from "@/components/custom/artwork-editor";
import { PhotoPrintPaper } from "@/components/custom/photo-print-paper";
import { createPrintPreview } from "@/components/custom/print-preview";
import { CheckIcon, CloseIcon, CropIcon, ImageIcon, UploadIcon } from "@/components/icons";
import { artworkThumbnail } from "@/lib/artwork-thumbnail";
import { DEFAULT_EDIT, isDefaultEdit, type ArtworkEdit } from "@/lib/artwork-edit";
import {
  prepareUpload,
  readImage,
  storeArtwork,
  untilProcessed,
  type Picked,
} from "@/lib/artwork-upload";
import { setGiftPhotos } from "@/lib/cart-changes";
import { ACCEPTED_MIME_TYPES, checkFile } from "@/lib/custom-poster";
import { HEIC_PICKER_TYPES, withoutHeic } from "@/lib/heic";
import {
  customProductConfig,
  photoPrintFormatFor,
  printAspectFor,
} from "@/lib/custom-products";
import { GIFT_PHOTOS, type GiftOption, type SavedGiftPhoto } from "@/lib/offers";
import type { GiftPhoto } from "@/lib/shopify/actions";
import styles from "./cart-drawer.module.css";

/** A photo picked in this panel, not uploaded yet. */
type NewPhoto = Picked & {
  kind: "new";
  key: string;
  edit: ArtworkEdit;
  /** The framed print, as a data URL, for the thumbnail. */
  preview: string | null;
};

/** A photo already on the gift. Its crop is baked into the file. */
type KeptPhoto = SavedGiftPhoto & { kind: "kept"; key: string; index: number };

type Photo = NewPhoto | KeptPhoto;

function printShape(option: GiftOption) {
  const config = customProductConfig(option.handle);
  const aspect = config ? printAspectFor(config, option.selections) : null;

  return {
    format: config ? photoPrintFormatFor(config, option.selections) : undefined,
    ratio: aspect ? aspect.width / aspect.height : 4 / 5,
  };
}

const plural = (count: number) => `${count} photo${count === 1 ? "" : "s"}`;

/**
 * Where the customer adds the photos the free pack is printed from: one for
 * each of its prints, each framed in the same crop editor as the custom print
 * pages.
 *
 * The crop is not left for the customer to discover: newly picked photos open
 * in the editor one after another, and every new thumbnail has a visible
 * Adjust button. Saved photos come back in here, each with Replace and Remove,
 * so changing one is a single step.
 */
export function GiftPhotos({
  option,
  saved,
  onClose,
}: {
  option: GiftOption;
  /** What is on the gift already. */
  saved: SavedGiftPhoto[];
  onClose: () => void;
}) {
  const { refresh } = useCart();
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [photos, setPhotos] = useState<Photo[]>(() =>
    saved.map((photo, index) => ({ ...photo, kind: "kept", key: photo.url, index })),
  );
  /** The photo a "Replace" is choosing a file for. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  /** New photos still to be shown in the editor, in order. */
  const [queue, setQueue] = useState<string[]>([]);
  const [edit, setEdit] = useState<ArtworkEdit>(DEFAULT_EDIT);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { format, ratio } = printShape(option);
  const busy = status !== null;
  const current = photos.find(
    (photo): photo is NewPhoto => photo.kind === "new" && photo.key === editing,
  );
  const missing = GIFT_PHOTOS - photos.length;
  const unchanged =
    photos.length === saved.length &&
    photos.every((photo, index) => photo.kind === "kept" && photo.index === index);

  // Opened from the checkout bar, the gift's line can be far down the cart, and
  // the panel would open out of sight.
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.closest("li")?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, []);

  // Object URLs stay allocated until revoked.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(
    () => () =>
      latest.current.forEach((photo) => {
        if (photo.kind === "new") URL.revokeObjectURL(photo.previewUrl);
      }),
    [],
  );

  const framed = (photo: Picked, crop: ArtworkEdit) =>
    createPrintPreview(photo.image, photo, crop, ratio)?.src ?? null;

  function choose(replace: Photo | null) {
    setError(null);
    setReplacing(replace?.key ?? null);
    inputRef.current?.click();
  }

  async function pick(files: FileList | null) {
    const chosen = [...(files ?? [])];
    if (chosen.length === 0) return;

    const target = photos.find((photo) => photo.key === replacing) ?? null;
    const room = target ? 1 : GIFT_PHOTOS - photos.length;
    const added: NewPhoto[] = [];
    let problem =
      !target && chosen.length > room
        ? `A pack has ${GIFT_PHOTOS} prints, so only ${plural(room)} more could be added.`
        : null;

    setStatus("Opening photos…");
    for (const picked of chosen.slice(0, room)) {
      // An iPhone photo (HEIC) becomes a JPEG before anything else sees it.
      const file = await withoutHeic(picked);
      const invalid = file instanceof File ? checkFile(file) : { message: file.error };
      const image = file instanceof File && !invalid ? await readImage(file) : null;
      if (image) {
        added.push({
          ...image,
          kind: "new",
          key: image.previewUrl,
          edit: DEFAULT_EDIT,
          preview: framed(image, DEFAULT_EDIT),
        });
      } else {
        problem = invalid?.message ?? `We couldn't read ${picked.name}.`;
      }
    }
    setStatus(null);
    setError(problem);
    setReplacing(null);
    if (added.length === 0) return;

    const base = withCurrentEdit(photos);
    let next: Photo[];
    if (target) {
      // In the same place, so the order of the prints doesn't shift.
      next = base.map((photo) => (photo.key === target.key ? added[0] : photo));
      if (target.kind === "new") URL.revokeObjectURL(target.previewUrl);
    } else {
      next = [...base, ...added];
    }
    setPhotos(next);

    // Straight into the first one, so the crop is seen, not hunted for.
    const keys = added.map((photo) => photo.key);
    const pending = [...queue.filter((key) => key !== target?.key), ...keys];
    setQueue(pending.slice(1));
    openKey(pending[0], next);
  }

  /** The photos with the open editor's crop written into its photo. */
  function withCurrentEdit(list: Photo[]): Photo[] {
    if (!current) return list;
    return list.map((photo) =>
      photo.key === current.key && photo.kind === "new"
        ? { ...photo, edit, preview: framed(photo, edit) }
        : photo,
    );
  }

  function openKey(key: string | undefined, list: Photo[]) {
    const photo = list.find(
      (entry): entry is NewPhoto => entry.kind === "new" && entry.key === key,
    );
    setEdit(photo?.edit ?? DEFAULT_EDIT);
    setEditing(photo?.key ?? null);
  }

  function open(photo: NewPhoto) {
    const next = withCurrentEdit(photos);
    setPhotos(next);
    setQueue((previous) => previous.filter((key) => key !== photo.key));
    openKey(photo.key, next);
  }

  /** Keeps the crop and moves on to the next new photo, if any. */
  function confirm() {
    if (!current) return;
    const next = withCurrentEdit(photos);
    setPhotos(next);
    setQueue(queue.slice(1));
    openKey(queue[0], next);
  }

  function drop(photo: Photo) {
    if (photo.kind === "new") URL.revokeObjectURL(photo.previewUrl);
    const rest = queue.filter((key) => key !== photo.key);
    setQueue(editing === photo.key ? rest.slice(1) : rest);
    if (editing === photo.key) openKey(rest[0], photos);
    setPhotos((previous) => previous.filter((entry) => entry.key !== photo.key));
  }

  async function save() {
    if (busy || missing > 0) return;
    if (unchanged) {
      onClose();
      return;
    }
    setError(null);

    // Whatever the open editor shows is what the customer expects printed.
    const final = withCurrentEdit(photos);
    setPhotos(final);
    setEditing(null);
    setQueue([]);

    try {
      const sent: GiftPhoto[] = [];
      const fresh = final.filter((photo) => photo.kind === "new").length;
      let uploaded = 0;

      for (const photo of final) {
        if (photo.kind === "kept") {
          sent.push({ kept: photo.index });
          continue;
        }

        uploaded += 1;
        setStatus(`Uploading photo ${uploaded} of ${fresh}…`);

        const upload = await prepareUpload(photo, photo.edit, ratio);
        if ("error" in upload) throw new Error(upload.error);

        const stored = await storeArtwork(upload.file, "free-gift");
        if ("error" in stored) throw new Error(stored.error);

        sent.push({ fileId: stored.fileId, crop: upload.crop });
      }

      setStatus("Saving your photos…");
      const result = await untilProcessed(() => setGiftPhotos(sent));
      await refresh();

      if (result.ok) onClose();
      else setError(result.message);
    } catch (failure) {
      console.error(failure);
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : "The upload didn't finish. Check your connection and try again.",
      );
    } finally {
      setStatus(null);
    }
  }

  const thumbnail = (photo: Photo) => {
    const src =
      photo.kind === "kept"
        ? artworkThumbnail(photo.url)
        : (photo.preview ?? photo.previewUrl);
    // A local data URL or an already resized CDN image.
    // eslint-disable-next-line @next/next/no-img-element
    const img = <img src={src} alt="" data-clarity-mask="true" className="size-full object-cover" />;
    return format ? <PhotoPrintPaper format={format}>{img}</PhotoPrintPaper> : img;
  };

  return (
    <div ref={panelRef} tabIndex={-1} role="group" aria-label="Photos for your free prints" className={styles.giftPanel}>
      <p className={styles.rewardDescription}>
        Your pack has {GIFT_PHOTOS} prints, so add {GIFT_PHOTOS} photos, one for
        each. You can adjust how each one is cropped.
      </p>

      <ul className={styles.giftPhotos} aria-label="Your photos">
        {photos.map((photo, index) => {
          const active = photo.key === editing;
          const adjusted =
            photo.kind === "new" && !isDefaultEdit(active ? edit : photo.edit);

          return (
            <li key={photo.key} data-active={active || undefined}>
              <button
                type="button"
                className={styles.giftPhotoOpen}
                disabled={busy}
                onClick={() => (photo.kind === "new" ? open(photo) : choose(photo))}
                aria-label={
                  photo.kind === "new"
                    ? `Adjust the crop of photo ${index + 1}`
                    : `Replace photo ${index + 1}`
                }
              >
                {thumbnail(photo)}
              </button>
              <button
                type="button"
                className={styles.giftPhotoRemove}
                onClick={() => drop(photo)}
                disabled={busy}
                aria-label={`Remove photo ${index + 1}`}
              >
                <CloseIcon className="size-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.giftPhotoAdjust}
                disabled={busy || active}
                onClick={() => (photo.kind === "new" ? open(photo) : choose(photo))}
                aria-hidden="true"
                tabIndex={-1}
              >
                {photo.kind === "kept" ? (
                  <>
                    <ImageIcon className="size-3" aria-hidden="true" />
                    Replace
                  </>
                ) : active ? (
                  "Editing"
                ) : adjusted ? (
                  <>
                    <CheckIcon className="size-3" aria-hidden="true" />
                    Adjusted
                  </>
                ) : (
                  <>
                    <CropIcon className="size-3" aria-hidden="true" />
                    Adjust
                  </>
                )}
              </button>
            </li>
          );
        })}
        {Array.from({ length: missing }, (_, index) => (
          <li key={`empty-${index}`}>
            <button
              type="button"
              className={styles.giftPhotoEmpty}
              disabled={busy}
              onClick={() => choose(null)}
              aria-label={`Add photo ${photos.length + index + 1}`}
            >
              <UploadIcon className="size-4" aria-hidden="true" />
              <span>{photos.length + index + 1}</span>
            </button>
          </li>
        ))}
      </ul>

      {current ? (
        <div className={styles.giftEditor}>
          <p className={styles.giftEditorTitle}>
            <CropIcon className="size-3.5" aria-hidden="true" />
            Photo {photos.indexOf(current) + 1} of {GIFT_PHOTOS}: adjust the crop
          </p>
          <ArtworkEditor
            image={current.image}
            imageUrl={current.previewUrl}
            size={current}
            sizeLabel={format?.label ?? ""}
            edit={edit}
            setEdit={setEdit}
            ratio={ratio}
            photoPrint={format}
            onConfirm={confirm}
            confirmLabel={queue.length > 0 ? "Next photo" : "Done"}
          />
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        multiple={replacing === null}
        accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
        className="hidden"
        aria-label="Choose photos for your free prints"
        onChange={(event) => {
          void pick(event.currentTarget.files).then(() => {
            if (inputRef.current) inputRef.current.value = "";
          });
        }}
      />

      <div className={styles.giftActions}>
        {missing > 0 ? (
          <button
            type="button"
            className={styles.offerApply}
            disabled={busy}
            onClick={() => choose(null)}
          >
            <UploadIcon className="size-3.5" aria-hidden="true" />
            {photos.length === 0 ? `Choose ${GIFT_PHOTOS} photos` : `Add ${plural(missing)}`}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.giftSubmit}
          disabled={busy || missing > 0}
          onClick={save}
        >
          Save photos
        </button>
        <button
          type="button"
          className={styles.giftCancel}
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>

      {missing > 0 && !busy ? (
        <p className={styles.rewardNotice}>
          Add {missing} more photo{missing === 1 ? "" : "s"} to save. All{" "}
          {GIFT_PHOTOS} are needed.
        </p>
      ) : null}
      {status ? (
        <p role="status" className={styles.rewardNotice}>
          {status}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
