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
import type { PhotoPrintFormat } from "@/lib/custom-products";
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

const plural = (count: number) => `${count} photo${count === 1 ? "" : "s"}`;

/**
 * Where a photo set (Retro Prints, Mini Pocket Prints) gets its photos: one
 * for each print in the set, each framed in the same crop editor as a single
 * custom print.
 *
 * Several photos can be chosen at once. New ones open in the editor one after
 * another ("Next photo"), so every crop is seen rather than hunted for, and
 * each thumbnail reopens its photo. The parent holds the photos, because it
 * uploads them; crops are written straight into them as they change.
 */
export function PhotoSetPicker({
  photos,
  setPhotos,
  count,
  ratio,
  format,
  disabled = false,
}: {
  photos: SetPhoto[];
  setPhotos: React.Dispatch<React.SetStateAction<SetPhoto[]>>;
  /** Prints in the selected set. */
  count: number;
  ratio: number;
  format?: PhotoPrintFormat;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  /** The photo a "Replace" is choosing a file for. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  /** New photos still to be shown in the editor, in order. */
  const [queue, setQueue] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const current = photos.find((photo) => photo.key === editing) ?? null;
  const missing = Math.max(0, count - photos.length);
  const extra = Math.max(0, photos.length - count);
  const paperRatio = format ? format.widthMm / format.heightMm : ratio;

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
    if (disabled) return;
    setError(null);
    setReplacing(replace);
    inputRef.current?.click();
  }

  async function pick(files: File[], replaceKey: string | null) {
    setReplacing(null);
    if (files.length === 0 || disabled) return;

    const target = photos.find((photo) => photo.key === replaceKey) ?? null;
    const room = target ? 1 : count - photos.length;
    if (room <= 0) {
      setError(`All ${count} photos are in. Remove one to add another.`);
      return;
    }

    let problem =
      !target && files.length > room
        ? `Only the first ${plural(room)} ${room === 1 ? "was" : "were"} added: this set has ${count} prints.`
        : null;

    setReading(true);
    const added: SetPhoto[] = [];
    for (const picked of files.slice(0, room)) {
      // An iPhone photo (HEIC) becomes a JPEG before anything else sees it.
      const file = await withoutHeic(picked);
      const invalid = file instanceof File ? checkFile(file) : { message: file.error };
      const image = file instanceof File && !invalid ? await readImage(file) : null;
      if (image) {
        added.push(
          framePhoto(
            { ...image, key: image.previewUrl, edit: DEFAULT_EDIT, preview: null, previewRatio: ratio },
            ratio,
          ),
        );
      } else {
        problem = invalid?.message ?? `We couldn't read ${picked.name}.`;
      }
    }
    setReading(false);
    setError(problem);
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
        A set of {count} is printed from {count} photos, one for each print.
        Choose them all at once if you like; tap a photo to adjust its crop.
      </p>

      <ul className="grid grid-cols-4 gap-3 sm:grid-cols-5" aria-label="Your photos">
        {photos.map((photo, index) => {
          const active = photo.key === editing;
          const src =
            photo.preview && photo.previewRatio === ratio ? photo.preview : photo.previewUrl;
          // A local data URL or object URL; nothing for next/image to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          const img = <img src={src} alt="" className="size-full object-cover" />;

          return (
            <li key={photo.key} className="relative">
              <button
                type="button"
                onClick={() => open(photo.key)}
                disabled={disabled}
                aria-label={`Adjust the crop of photo ${index + 1}`}
                aria-current={active || undefined}
                className={cn(
                  "block w-full overflow-hidden rounded-sm bg-white shadow-card ring-2 transition",
                  active ? "ring-brand-500" : "ring-ink-100 hover:ring-ink-300",
                  index >= count && "opacity-40",
                )}
              >
                {format ? (
                  <PhotoPrintPaper format={format}>{img}</PhotoPrintPaper>
                ) : (
                  <div style={{ aspectRatio: ratio }}>{img}</div>
                )}
              </button>
              <button
                type="button"
                onClick={() => drop(photo)}
                disabled={disabled}
                aria-label={`Remove photo ${index + 1}`}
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
        })}

        {Array.from({ length: missing }, (_, index) => (
          <li key={`empty-${index}`}>
            <button
              type="button"
              onClick={() => choose(null)}
              disabled={disabled || reading}
              aria-label={`Add photo ${photos.length + index + 1}`}
              style={{ aspectRatio: paperRatio }}
              className="flex w-full flex-col items-center justify-center gap-1 rounded-sm border-2 border-dashed border-ink-200 bg-ink-100 text-ink-500 transition-colors hover:border-brand-400 hover:bg-brand-50/40 hover:text-brand-700 disabled:opacity-50"
            >
              <UploadIcon className="size-4" aria-hidden="true" />
              <span className="text-xs font-medium">{photos.length + index + 1}</span>
            </button>
          </li>
        ))}
      </ul>

      {current ? (
        <div className="rounded-card border border-ink-200 bg-white p-3 sm:p-4">
          <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-ink-900">
            <CropIcon className="size-4" aria-hidden="true" />
            Photo {photos.indexOf(current) + 1} of {count}: adjust the crop
          </p>
          <ArtworkEditor
            image={current.image}
            imageUrl={current.previewUrl}
            size={current}
            sizeLabel={format?.label ?? ""}
            edit={current.edit}
            setEdit={setCurrentEdit}
            ratio={ratio}
            photoPrint={format}
            onConfirm={confirm}
            confirmLabel={queue.length > 0 ? "Next photo" : "Done"}
          />
          <button
            type="button"
            onClick={() => choose(current.key)}
            disabled={disabled}
            className="mt-2 min-h-11 text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-brand-700 disabled:opacity-50"
          >
            Replace this photo
          </button>
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        multiple={replacing === null}
        accept={[...ACCEPTED_MIME_TYPES, ...HEIC_PICKER_TYPES].join(",")}
        className="hidden"
        aria-label="Choose photos for your prints"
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
          disabled={disabled || reading}
          className="flex w-full items-center gap-3 rounded-card border-2 border-dashed border-ink-200 bg-ink-100 px-4 py-4 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/40 disabled:opacity-50 sm:px-5"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-brand-600 shadow-card">
            <UploadIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink-900">
              {photos.length === 0 ? `Choose ${count} photos` : `Add ${plural(missing)} more`}
            </span>
            <span className="mt-1 block text-xs text-ink-600">
              Drag and drop or pick several at once. JPG, PNG, WebP or HEIC, up to{" "}
              {formatBytes(MAX_FILE_BYTES)} each
            </span>
          </span>
        </button>
      ) : null}

      {reading ? (
        <p role="status" className="text-sm text-ink-600">
          Opening photos…
        </p>
      ) : null}
      {extra > 0 ? (
        <p role="alert" className="text-sm font-medium text-brand-700">
          A set of {count} takes {count} photos. Remove {plural(extra)}, or pick a bigger set.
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
