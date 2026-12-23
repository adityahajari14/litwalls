/**
 * The browser's half of getting a customer's image into the store, shared by
 * the custom product pages and the free gift in the cart.
 */

import {
  cropRect,
  describeEdit,
  exportEdit,
  isDefaultEdit,
  type ArtworkEdit,
} from "@/lib/artwork-edit";
import { formatBytes, MAX_UPLOAD_BYTES } from "@/lib/custom-poster";
import { createArtworkUpload, registerArtwork } from "@/lib/shopify/actions";
import type { StagedTarget } from "@/lib/shopify/admin";

export type Picked = {
  file: File;
  /** Object URL the image was decoded from. Revoked on replace — these leak otherwise. */
  previewUrl: string;
  /** The decoded image: what the preview and the final export both draw from. */
  image: HTMLImageElement;
  width: number;
  height: number;
};

/** How many times to ask Shopify whether it has finished processing a file. */
const PROCESSING_ATTEMPTS = 10;

/** Decodes the image and reads its dimensions. Null when it can't be read. */
export function readImage(file: File): Promise<Picked | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () =>
      resolve({
        file,
        previewUrl: url,
        image: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };

    img.src = url;
  });
}

/** "My Photo (2).png" → "my-photo-2-print.jpg": a name safe in a URL. */
function printFileName(original: string): string {
  const stem =
    original
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "artwork";

  return `${stem}-print.jpg`;
}

/**
 * The file to send, with the customer's framing baked in.
 *
 * An image that already fits, and that nobody has touched, goes up exactly as
 * it was picked — re-encoding it would only cost quality. Anything else is
 * redrawn to the crop, so the printer receives precisely what the preview
 * showed and has no framing decision left to make.
 *
 * If the browser cannot do that (see exportEdit), the original goes up instead
 * with the crop written out in words. Slower for whoever prints it; infinitely
 * better than a blank poster.
 */
export async function prepareUpload(
  image: Picked,
  edit: ArtworkEdit,
  ratio: number,
): Promise<{ file: File; crop?: string } | { error: string }> {
  const frame = cropRect(image, edit, ratio);
  const asPicked =
    isDefaultEdit(edit) &&
    Math.abs(frame.width - image.width) < 0.001 &&
    Math.abs(frame.height - image.height) < 0.001;
  const originalFits = image.file.size <= MAX_UPLOAD_BYTES;

  if (asPicked && originalFits) return { file: image.file };

  const exported = await exportEdit(image.image, image, edit, ratio);

  if (exported && exported.blob.size <= MAX_UPLOAD_BYTES) {
    return {
      file: new File([exported.blob], printFileName(image.file.name), {
        type: "image/jpeg",
      }),
    };
  }

  if (originalFits) {
    return {
      file: image.file,
      crop: asPicked ? undefined : describeEdit(image, edit, ratio),
    };
  }

  return {
    error: `That file is ${formatBytes(image.file.size)}, over the ${formatBytes(MAX_UPLOAD_BYTES)} we can accept, and this browser couldn't shrink it. Try a smaller copy.`,
  };
}

/**
 * Uploads straight to Shopify's storage using the pre-signed target.
 *
 * The signed parameters must be appended *before* the file — S3-style
 * pre-signed POSTs ignore any field that follows the file part, so putting the
 * file first silently strips the auth and the upload 403s.
 */
export async function uploadToShopify(target: StagedTarget, file: File) {
  const form = new FormData();
  for (const { name, value } of target.parameters) {
    form.append(name, value);
  }
  form.append("file", file);

  const response = await fetch(target.url, { method: "POST", body: form });

  if (!response.ok) {
    throw new Error(`Upload failed with ${response.status}`);
  }
}

/**
 * Gets a prepared file into Shopify as a permanent file and returns its id.
 * `usedFor` (the product's handle, or "free-gift") picks its folder in Files.
 */
export async function storeArtwork(
  file: File,
  usedFor: string,
): Promise<{ fileId: string } | { error: string }> {
  const staged = await createArtworkUpload({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!staged.ok) return { error: staged.message };

  await uploadToShopify(staged.target, file);

  const registered = await registerArtwork(staged.target.resourceUrl, usedFor);
  if (!registered.ok) return { error: registered.message };

  return { fileId: registered.fileId };
}

/**
 * Asks again while Shopify is still processing a file. It does that in the
 * background and the server only waits a few seconds per call, so a large
 * upload takes a few asks.
 */
export async function untilProcessed<Result extends { ok: boolean }>(
  call: () => Promise<Result>,
): Promise<Result> {
  let result = await call();

  for (
    let attempt = 1;
    !result.ok && "processing" in result && attempt < PROCESSING_ATTEMPTS;
    attempt++
  ) {
    result = await call();
  }

  return result;
}
