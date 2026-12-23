/**
 * HEIC / HEIF: the format iPhones (and many Android phones) save camera photos
 * in. Only Safari can draw one; Chrome, Edge and Firefox cannot, so the crop
 * editor, the previews and the print export would all fail on it. A picked
 * HEIC is therefore turned into a JPEG in the browser, first thing, and
 * everything after that sees an ordinary JPEG. Nothing HEIC reaches the store.
 *
 * Browser-only. The decoder (libheif, via heic-to, about 3MB) is loaded the
 * first time a HEIC is picked, never for anyone else.
 */

import { formatBytes, MAX_FILE_BYTES } from "@/lib/custom-poster";

/** What file pickers offer on top of the accepted types: HEIC, by type and by name. */
export const HEIC_PICKER_TYPES = ["image/heic", "image/heif", ".heic", ".heif"];

/**
 * By type or by name: Chrome on Windows and Android often reports no type at
 * all for a .heic file.
 */
export function looksLikeHeic(file: File): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/**
 * The file to carry on with: a HEIC as a full-quality JPEG (same pixels,
 * turned the right way up), anything else unchanged.
 */
export async function withoutHeic(file: File): Promise<File | { error: string }> {
  if (!looksLikeHeic(file)) return file;

  if (file.size > MAX_FILE_BYTES) {
    return {
      error: `That photo is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)}.`,
    };
  }

  try {
    const { heicTo } = await import("heic-to");
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
    const stem = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([jpeg], `${stem}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch (error) {
    console.error("HEIC conversion failed", error);
    return {
      error: "We couldn't open that HEIC photo. Try saving it as a JPG and uploading that.",
    };
  }
}
