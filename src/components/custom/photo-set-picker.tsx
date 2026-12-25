"use client";

import { useRef, useState, type SetStateAction } from "react";

import { ArtworkEditor } from "@/components/custom/artwork-editor";
import { PhotoPrintPaper } from "@/components/custom/photo-print-paper";
import { createPrintPreview } from "@/components/custom/print-preview";
import { CheckIcon, CloseIcon, CropIcon, UploadIcon } from "@/components/icons";
import { DEFAULT_EDIT, isDefaultEdit, type ArtworkEdit } from "@/lib/artwork-edit";
import { readImage, type Picked } from "@/lib/artwork-upload";
import { cn } from "@/lib/cn";
import { HEIC_PICKER_TYPES, withoutHeic } from "@/lib/heic";
import {
  ACCEPTED_MIME_TYPES,
  checkFile,
  formatBytes,
  MAX_FILE_BYTES,
} from "@/lib/custom-poster";
import { packLabel, type PhotoPrintFormat } from "@/lib/custom-products";
import type { CustomUploadPhoto } from "@/lib/shopify/actions";

/** One photo of a set, picked in the browser and not necessarily uploaded. */
export type SetPhoto = Picked & {
  key: string;
  edit: ArtworkEdit;
  /** The framed print, as a data URL, made at `previewRatio`. */
  preview: string | null;
  previewRatio: number;
  /** The upload made from this exact framing, reused if Add to cart is retried. */
  saved?: CustomUploadPhoto & { signature: string };
};

/** Redraws a photo's thumbnail for the print shape it will be printed in. */
export function framePhoto(photo: SetPhoto, ratio: number): SetPhoto {
  return {
    ...photo,
    preview: createPrintPreview(photo.image, photo, photo.edit, ratio)?.src ?? null,
    previewRatio: ratio,
  };
}

/** Frees the object URLs the photos were decoded from. */
export function releasePhotos(photos: SetPhoto[]) {
  photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
}

/** A picked image as one entry of a set, framed for `ratio`. */
export function toSetPhoto(image: Picked, ratio: number, edit: ArtworkEdit = DEFAULT_EDIT): SetPhoto {
  return framePhoto(
    { ...image, key: image.previewUrl, edit, preview: null, previewRatio: ratio },
    ratio,
  );
}

/**
 * Opens picked files one by one: an iPhone photo (HEIC) becomes a JPEG, then
 * each is checked and decoded. Files that can't be used are skipped, and the
 * last reason is returned for the customer.
 */
export async function readPhotos(
  files: File[],
  ratio: number,
  onProgress: (message: string) => void,
  noun = "photo",
): Promise<{ added: SetPhoto[]; problem: string | null }> {
  const added: SetPhoto[] = [];
  const skipped: { name: string; reason: string }[] = [];

  for (const [index, picked] of files.entries()) {
    onProgress(
      files.length > 1 ? `Opening ${noun} ${index + 1} of ${files.length}…` : `Opening ${noun}…`,
    );
    const file = await withoutHeic(picked);
    const invalid = file instanceof File ? checkFile(file) : { message: file.error };
    const image = file instanceof File && !invalid ? await readImage(file) : null;
    if (image) {
      added.push(toSetPhoto(image, ratio));
    } else {
      skipped.push({
        name: picked.name,
        reason: invalid?.message ?? "We couldn't read it. Try saving it as a JPG.",
      });
    }
  }

  // Every file that was left out is named, so none goes missing unnoticed.
  const problem =
    skipped.length === 0
      ? null
      : skipped.length === 1
        ? `${skipped[0].name} wasn't added. ${skipped[0].reason}`
        : `${skipped.length} files weren't added: ${skipped.map((entry) => entry.name).join(", ")}. Use JPG, PNG, WebP or HEIC images up to ${formatBytes(MAX_FILE_BYTES)}.`;

  return { added, problem };
}

const GRID = "grid grid-cols-4 gap-3 sm:grid-cols-5";
/** Landscape prints (a split poster) need wider tiles to be seen. */
const WIDE_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3";

/**
 * Several prints, each from its own photo, each framed in the same crop
 * editor as a single custom print. Two uses:
 *
 * - **Photo packs** (Retro Prints, Mini Pocket Prints, `packs` given): one
 *   photo per print. The parent decides the packs (planPacks); photos fill
 *   them in order, empty prints show as slots, and more photos than the packs
 *   hold make the parent plan another. With more than one pack, the photos
 *   are shown pack by pack.
 * - **Posters** (`unit="poster"`, no `packs`): each image is its own poster,
 *   so there are no slots to fill, only more to add.
 *
 * Several photos can be chosen at once. New ones open in the editor one after
 * another ("Next photo"), so every crop is seen rather than hunted for, and
 * each thumbnail reopens its photo. The parent holds the photos, because it
 * uploads them; crops are written straight into them as they change.
 */
export function PhotoSetPicker({
  photos,
  setPhotos,
  packs,
  max,
  ratio,
  format,
  unit = "photo",
  sizeLabel,
  panels = 1,
  disabled = false,
}: {
  photos: SetPhoto[];
  setPhotos: React.Dispatch<React.SetStateAction<SetPhoto[]>>;
  /** Prints in each pack, in the order the photos fill them. Posters have none. */
  packs?: number[];
  /** Most photos that can be added. */
  max: number;
  ratio: number;
  format?: PhotoPrintFormat;
  /** What one entry is called: a photo in a pack, or a whole poster. */
  unit?: "photo" | "poster";
  /** Shown in the editor, e.g. "A4". Defaults to the photo format's. */
  sizeLabel?: string;
  /** Panels each print is split across (a split poster's three). */
  panels?: number;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  /** The photo a "Replace" is choosing a file for. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  /** New photos still to be shown in the editor, in order. */
  const [queue, setQueue] = useState<string[]>([]);
  /** "Opening photo 3 of 12…" while new photos are read. */
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const posters = unit === "poster";
  // What the customer picks: photos for a pack, images for posters.
  const noun = posters ? "image" : "photo";
  const plural = (count: number) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const Unit = posters ? "Poster" : "Photo";

  const current = photos.find((photo) => photo.key === editing) ?? null;
  const capacity = packs ? packs.reduce((sum, size) => sum + size, 0) : photos.length;
  const missing = Math.max(0, capacity - photos.length);
  const full = photos.length >= max;
  const paperRatio = format ? format.widthMm / format.heightMm : ratio;
  const most = `That's ${max} ${posters ? "posters" : "photos"}, the most we can take at once.`;
  const tooMany = `${most} Add these to your cart, then come back for more.`;

  /** Closes the open photo (redrawing its thumbnail) and opens `key`. */
  function show(key: string | null) {
    if (editing && editing !== key) {
      setPhotos((list) =>
        list.map((photo) => (photo.key === editing ? framePhoto(photo, ratio) : photo)),
      );
    }
    setEditing(key);
  }

  function setCurrentEdit(next: SetStateAction<ArtworkEdit>) {
    setPhotos((list) =>
      list.map((photo) =>
        photo.key === editing
          ? { ...photo, edit: typeof next === "function" ? next(photo.edit) : next }
          : photo,
      ),
    );
  }

  function choose(replace: string | null) {
    if (disabled || reading) return;
    setError(null);
    setReplacing(replace);
    inputRef.current?.click();
  }

  async function pick(files: File[], replaceKey: string | null) {
    setReplacing(null);
    if (files.length === 0 || disabled || reading) return;

    const target = photos.find((photo) => photo.key === replaceKey) ?? null;
    const room = target ? 1 : max - photos.length;
    if (room <= 0) {
      setError(tooMany);
      return;
    }

    const overflow =
      !target && files.length > room
        ? `Only the first ${plural(room)} ${room === 1 ? "was" : "were"} added: we can take ${max} ${posters ? "posters" : "photos"} at once. Add these to your cart, then come back for the rest.`
        : null;

    const { added, problem } = await readPhotos(
      files.slice(0, room),
      ratio,
      setReading,
      noun,
    );
    setReading(null);
    setError([overflow, problem].filter(Boolean).join(" ") || null);
    if (added.length === 0) return;

    if (target) {
      // In the same place, so the order of the prints doesn't shift.
      URL.revokeObjectURL(target.previewUrl);
      setPhotos((list) => list.map((photo) => (photo.key === target.key ? added[0] : photo)));
    } else {
      setPhotos((list) => [...list, ...added]);
    }

    // Straight into the first new one, so its crop is seen; the rest follow
    // it, then any that were already waiting.
    const keys = added.map((photo) => photo.key);
    setQueue([...keys.slice(1), ...queue.filter((key) => key !== target?.key)]);
    show(keys[0]);
  }

  /** Keeps the crop and moves on to the next new photo, if any. */
  function confirm() {
    const [next, ...rest] = queue;
    setQueue(rest);
    show(next ?? null);
  }

  function open(key: string) {
    setQueue((previous) => previous.filter((entry) => entry !== key));
    show(key);
  }

  function drop(photo: SetPhoto) {
    URL.revokeObjectURL(photo.previewUrl);
    const rest = queue.filter((key) => key !== photo.key);
    if (editing === photo.key) {
      setQueue(rest.slice(1));
      setEditing(rest[0] ?? null);
    } else {
      setQueue(rest);
    }
    setPhotos((list) => list.filter((entry) => entry.key !== photo.key));
    setError(null);
  }

  function tile(photo: SetPhoto, index: number) {
    const active = photo.key === editing;
    const src = photo.preview && photo.previewRatio === ratio ? photo.preview : photo.previewUrl;
    // A local data URL or object URL; nothing for next/image to optimise.
    // eslint-disable-next-line @next/next/no-img-element
    const img = <img src={src} alt="" data-clarity-mask="true" className="size-full object-cover" />;

    return (
      <li key={photo.key} className="relative">
        <button
          type="button"
          onClick={() => open(photo.key)}
          disabled={disabled}
          aria-label={`Adjust the crop of ${Unit.toLowerCase()} ${index + 1}`}
          aria-current={active || undefined}
          className={cn(
            "block w-full overflow-hidden rounded-sm bg-white shadow-card ring-2 transition",
            active ? "ring-brand-500" : "ring-ink-100 hover:ring-ink-300",
          )}
        >
          {format ? (
            <PhotoPrintPaper format={format}>{img}</PhotoPrintPaper>
          ) : (
            <div className="relative" style={{ aspectRatio: ratio }}>
              {img}
              {panels > 1 ? (
                // Where the print is cut into its panels.
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 grid"
                  style={{ gridTemplateColumns: `repeat(${panels}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: panels }, (_, index) => (
                    <span key={index} className="border-white/90 not-first:border-l" />
                  ))}
                </span>
              ) : null}
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => drop(photo)}
          disabled={disabled}
          aria-label={`Remove ${Unit.toLowerCase()} ${index + 1}`}
          className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-ink-950 text-white shadow-card hover:bg-brand-700 disabled:opacity-50"
        >
          <CloseIcon className="size-3" aria-hidden="true" />
        </button>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-full bg-white/90 px-1 py-0.5 text-[10px] font-medium text-ink-800 shadow-sm"
        >
          {active ? (
            "Editing"
          ) : isDefaultEdit(photo.edit) ? (
            <>
              <CropIcon className="size-3" />
              Adjust
            </>
          ) : (
            <>
              <CheckIcon className="size-3" />
              Adjusted
            </>
          )}
        </span>
      </li>
    );
  }

  /** An empty print, numbered across all the packs; or, for posters, "add one". */
  function slot(index: number) {
    return (
      <li key={`empty-${index}`}>
        <button
          type="button"
          onClick={() => choose(null)}
          disabled={disabled || Boolean(reading)}
          aria-label={posters ? "Add another image" : `Add photo ${index + 1}`}
          style={{ aspectRatio: paperRatio }}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-sm border-2 border-dashed border-ink-200 bg-ink-100 text-ink-500 transition-colors hover:border-brand-400 hover:bg-brand-50/40 hover:text-brand-700 disabled:opacity-50"
        >
          <UploadIcon className="size-4" aria-hidden="true" />
          <span className="text-xs font-medium">{posters ? "Add" : index + 1}</span>
        </button>
      </li>
    );
  }

  return (
    <div
      className={cn(
        "space-y-4 rounded-card transition-colors",
        dragging && "bg-brand-50 outline-2 outline-offset-4 outline-brand-400 outline-dashed",
      )}
      onDragOver={(event) => {
        if (disabled) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void pick([...(event.dataTransfer.files ?? [])], null);
      }}
    >
      <p className="text-sm text-ink-600">
        {posters && panels > 1 ? (
          <>
            Each image becomes its own split poster, printed across {panels}{" "}
            panels at the size you picked. Tap a poster to adjust its crop.
          </>
        ) : posters ? (
          <>
            Each image becomes its own poster, printed at the size you picked.
            Tap a poster to adjust its crop.
          </>
        ) : (
          <>
            Each print is made from one of your photos. Choose them all at once
            if you like, and tap a photo to adjust its crop. Got more photos
            than one pack holds? Add them too, and we&apos;ll start another
            pack.
          </>
        )}
      </p>

      {packs && packs.length > 1 ? (
        <div className="space-y-5">
          {packs.map((size, packIndex) => {
            const from = packs.slice(0, packIndex).reduce((sum, entry) => sum + entry, 0);
            const inPack = photos.slice(from, from + size);
            const done = inPack.length === size;

            return (
              <section key={packIndex} aria-label={`Pack ${packIndex + 1}, ${packLabel(size)}`}>
                <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                  <p className="font-medium text-ink-900">
                    Pack {packIndex + 1}{" "}
                    <span className="font-normal text-ink-500">· {packLabel(size)}</span>
                  </p>
                  <p
                    className={cn(
                      "flex items-center gap-1 text-xs font-medium",
                      done ? "text-success" : "text-ink-500",
                    )}
                  >
                    {done ? (
                      <>
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                        Full
                      </>
                    ) : (
                      `${inPack.length} of ${size} photos`
                    )}
                  </p>
                </div>
                <ul className={GRID} aria-label={`Photos in pack ${packIndex + 1}`}>
                  {inPack.map((photo, index) => tile(photo, from + index))}
                  {Array.from({ length: size - inPack.length }, (_, index) =>
                    slot(from + inPack.length + index),
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <ul
          className={ratio > 1 ? WIDE_GRID : GRID}
          aria-label={posters ? "Your posters" : "Your photos"}
        >
          {photos.map((photo, index) => tile(photo, index))}
          {Array.from({ length: missing }, (_, index) => slot(photos.length + index))}
          {posters && !full ? slot(photos.length) : null}
        </ul>
      )}

      {current ? (
        <div className="rounded-card border border-ink-200 bg-white p-3 sm:p-4">
          <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-ink-900">
            <CropIcon className="size-4" aria-hidden="true" />
            {Unit} {photos.indexOf(current) + 1} of {photos.length}: adjust the crop
          </p>
          <ArtworkEditor
            image={current.image}
            imageUrl={current.previewUrl}
            size={current}
            sizeLabel={sizeLabel ?? format?.label ?? ""}
            edit={current.edit}
            setEdit={setCurrentEdit}
            ratio={ratio}
            panels={panels}
            photoPrint={format}
            onConfirm={confirm}
            confirmLabel={queue.length > 0 ? `Next ${Unit.toLowerCase()}` : "Done"}
          />
          <button
            type="button"
            onClick={() => choose(current.key)}
            disabled={disabled}
            className="mt-2 min-h-11 text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-brand-700 disabled:opacity-50"
          >
            {posters ? "Replace this image" : "Replace this photo"}
          </button>
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        multiple={replacing === null}
        accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
        className="hidden"
        aria-label={posters ? "Choose images for your posters" : "Choose photos for your prints"}
        disabled={disabled}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          void pick(files, replacing);
        }}
      />

      {missing > 0 ? (
        <button
          type="button"
          onClick={() => choose(null)}
          disabled={disabled || Boolean(reading)}
          className="flex w-full items-center gap-3 rounded-card border-2 border-dashed border-ink-200 bg-ink-100 px-4 py-4 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/40 disabled:opacity-50 sm:px-5"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-brand-600 shadow-card">
            <UploadIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink-900">
              {photos.length === 0
                ? `Choose ${capacity} photos`
                : `Add ${missing} more photo${missing === 1 ? "" : "s"}`}
            </span>
            <span className="mt-1 block text-xs text-ink-600">
              Drag and drop or pick several at once. JPG, PNG, WebP or HEIC, up to{" "}
              {formatBytes(MAX_FILE_BYTES)} each
            </span>
          </span>
        </button>
      ) : !full && photos.length > 0 ? (
        <button
          type="button"
          onClick={() => choose(null)}
          disabled={disabled || Boolean(reading)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ink-200 bg-white px-4 text-sm font-medium text-ink-900 transition-colors hover:border-brand-400 hover:text-brand-700 disabled:opacity-50"
        >
          <UploadIcon className="size-4" aria-hidden="true" />
          {posters ? "Add more images" : "Add more photos for another pack"}
        </button>
      ) : full && !error ? (
        <p className="text-xs text-ink-600">
          {most} For more, add these to your cart and come back.
        </p>
      ) : null}

      {reading ? (
        <p role="status" className="text-sm text-ink-600">
          {reading}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-brand-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
