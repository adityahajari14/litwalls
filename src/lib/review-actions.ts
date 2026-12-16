"use server";

import {
  MAX_REVIEW_PHOTOS,
  splitReviewVideo,
  type ReviewMediaKind,
} from "@/lib/review-media";
import { reviewsConfigured } from "@/lib/reviews";
import type { StagedTarget } from "@/lib/shopify/admin";
import { getProduct } from "@/lib/shopify/products";
import {
  createReviewFile,
  reviewFileUrls,
  stageReviewFile,
} from "@/lib/shopify/review-files";

export type ReviewResult =
  | { status: "sent" }
  | { status: "error"; message: string };

const UPLOAD_FAILED = "We couldn't upload that file. Please try again.";

function isKind(value: unknown): value is ReviewMediaKind {
  return value === "photo" || value === "video";
}

/** A pre-signed target for the browser to upload one photo or video to. */
export async function startReviewUpload(
  kind: ReviewMediaKind,
  type: string,
  size: number,
): Promise<{ target: StagedTarget } | { error: string }> {
  if (!reviewsConfigured() || !isKind(kind)) return { error: UPLOAD_FAILED };

  try {
    return await stageReviewFile(kind, String(type), Number(size));
  } catch (error) {
    console.error("Could not stage a review upload", error);
    return { error: UPLOAD_FAILED };
  }
}

/** Turns a finished upload into a file in the store and returns its id. */
export async function finishReviewUpload(
  kind: ReviewMediaKind,
  resourceUrl: string,
): Promise<{ id: string } | { error: string }> {
  if (!reviewsConfigured() || !isKind(kind)) return { error: UPLOAD_FAILED };

  try {
    return { id: await createReviewFile(kind, String(resourceUrl)) };
  } catch (error) {
    console.error("Could not save a review upload", error);
    return { error: UPLOAD_FAILED };
  }
}

/**
 * Sends a review written on the product page to Judge.me.
 *
 * Creating a review needs no API token. Judge.me records it as unverified and
 * applies the shop's own moderation settings, so nothing here decides whether
 * it gets published. Anyone can POST to a server action, so every field is
 * checked here rather than trusted from the form.
 */
export async function submitReview(
  handle: string,
  formData: FormData,
): Promise<ReviewResult> {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const fail = (message: string): ReviewResult => ({ status: "error", message });

  // Honeypot: hidden from people, filled in by form bots.
  if (field("website")) return { status: "sent" };

  const rating = field("rating");
  const name = field("name");
  const email = field("email");
  const title = field("title");
  // A video link only ever gets onto a review from the upload below.
  const { body } = splitReviewVideo(field("body"));

  if (!/^[1-5]$/.test(rating)) return fail("Choose a star rating.");
  if (!name || name.length > 80) return fail("Enter your name.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail("Enter a valid email address.");
  }
  if (title.length > 120) return fail("Keep the title under 120 characters.");
  if (!body) return fail("Write a few words about the poster.");
  if (body.length > 3000) return fail("Keep the review under 3,000 characters.");

  const photoIds = formData.getAll("photoId").map(String);
  const videoId = field("videoId") || null;
  if (photoIds.length > MAX_REVIEW_PHOTOS) {
    return fail(`Add up to ${MAX_REVIEW_PHOTOS} photos.`);
  }

  const shopDomain = process.env.JUDGEME_SHOP_DOMAIN;
  if (!shopDomain || !reviewsConfigured()) {
    return fail("Reviews aren't available right now. Please try again later.");
  }

  const retry = "We couldn't send your review. Please try again in a minute.";
  try {
    const product = await getProduct(handle);
    const id = product?.id.match(/\/(\d+)(?:\?|$)/)?.[1];
    if (!id) return fail(retry);

    const media = await reviewFileUrls(photoIds, videoId);

    const response = await fetch("https://judge.me/api/v1/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shop_domain: shopDomain,
        platform: "shopify",
        id: Number(id),
        name,
        email,
        rating: Number(rating),
        title: title || undefined,
        body: media.video ? `${body}\n\nVideo: ${media.video}` : body,
        // Without Shopify's ?v= query, so the URL ends in the .jpg that
        // Judge.me looks for.
        picture_urls: media.photos.length
          ? media.photos.map((url) => url.split("?")[0])
          : undefined,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });

    if (!response.ok) {
      console.error(`Judge.me rejected a review: ${response.status}`);
      return fail(retry);
    }
  } catch (error) {
    console.error("Could not send a review to Judge.me", error);
    return fail(retry);
  }

  return { status: "sent" };
}
