/**
 * What a customer can attach to a review. Shared by the form and the server.
 *
 * Photos go to Judge.me as picture URLs. Judge.me's API takes no video, so a
 * video is kept in Shopify Files and its link rides at the end of the review
 * text: visible to whoever moderates the review, and lifted back out into a
 * player when the review is shown here.
 */

export type ReviewMediaKind = "photo" | "video";

export const MAX_REVIEW_PHOTOS = 5;

/** Judge.me's own limit per picture. */
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const TYPES: Record<ReviewMediaKind, Record<string, string>> = {
  // Photos are re-encoded to JPEG in the browser before they are uploaded.
  photo: { "image/jpeg": "jpg" },
  video: { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" },
};

export const VIDEO_ACCEPT = Object.keys(TYPES.video).join(",");

/** The file extension to store this upload under, or why it can't be taken. */
export function checkReviewFile(
  kind: ReviewMediaKind,
  type: string,
  size: number,
): { extension: string } | { error: string } {
  const extension = TYPES[kind]?.[type];
  if (!extension) {
    return {
      error:
        kind === "video"
          ? "Choose an MP4, MOV or WebM video."
          : "We couldn't use that photo. Try a JPG or PNG.",
    };
  }
  if (!Number.isFinite(size) || size <= 0) return { error: "That file is empty." };
  if (kind === "video" && size > MAX_VIDEO_BYTES) {
    return { error: "That video is over 50 MB. Try a shorter clip." };
  }
  if (kind === "photo" && size > MAX_PHOTO_BYTES) {
    return { error: "That photo is over 10 MB. Try a smaller copy." };
  }
  return { extension };
}

export const REVIEW_FILE_PREFIX = "litwalls-review-";

// Pinned to this store's folder on Shopify's CDN, so a link typed into a
// review can't put a video from anywhere else on a product page.
const VIDEO_LINK =
  /(?:Video:\s*)?(https:\/\/cdn\.shopify\.com\/s\/files\/1\/0684\/9826\/0142\/files\/litwalls-review-[\w-]+\.(?:mp4|mov|webm)(?:\?v=\d+)?)/g;

/** Separates an attached video's link from the words of the review. */
export function splitReviewVideo(text: string): {
  body: string;
  video: string | null;
} {
  let video: string | null = null;
  const body = text.replace(VIDEO_LINK, (_match, url: string) => {
    video = url;
    return "";
  });
  return { body: body.trim(), video };
}
