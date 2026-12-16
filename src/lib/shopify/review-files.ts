import "server-only";

import { randomUUID } from "node:crypto";

import {
  checkReviewFile,
  REVIEW_FILE_PREFIX,
  type ReviewMediaKind,
} from "@/lib/review-media";
import { admin, createStagedUpload, type StagedTarget } from "@/lib/shopify/admin";
import { ShopifyError } from "@/lib/shopify/client";

/**
 * Photos and videos attached to reviews, kept in Shopify Files.
 *
 * The browser uploads to a pre-signed target and from then on only ever refers
 * to the file by id. URLs are looked up here, and only for files this module
 * created, so a submitted review can't point at anything else in the store
 * (customers' order artwork lives in Files too) or on the web.
 */

const ALT: Record<ReviewMediaKind, string> = {
  photo: "Customer review photo",
  video: "Customer review video",
};

export async function stageReviewFile(
  kind: ReviewMediaKind,
  type: string,
  size: number,
): Promise<{ target: StagedTarget } | { error: string }> {
  const checked = checkReviewFile(kind, type, size);
  if ("error" in checked) return checked;

  const target = await createStagedUpload({
    filename: `${REVIEW_FILE_PREFIX}${randomUUID()}.${checked.extension}`,
    mimeType: type,
    fileSize: size,
  });
  return { target };
}

export async function createReviewFile(
  kind: ReviewMediaKind,
  resourceUrl: string,
): Promise<string> {
  const url = new URL(resourceUrl);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "shopify-staged-uploads.storage.googleapis.com" ||
    !url.pathname.split("/").pop()?.startsWith(REVIEW_FILE_PREFIX)
  ) {
    throw new ShopifyError("Not a staged review upload");
  }

  const data = await admin<{
    fileCreate: {
      files: { id: string }[] | null;
      userErrors: { message: string }[];
    };
  }>(
    /* GraphQL */ `
      mutation ReviewFileCreate($files: [FileCreateInput!]!) {
        fileCreate(files: $files) {
          files {
            id
          }
          userErrors {
            message
          }
        }
      }
    `,
    {
      files: [
        {
          originalSource: url.toString(),
          // A video goes in as a plain file: that is served as it is within
          // seconds, where Shopify's VIDEO type transcodes for minutes first.
          contentType: kind === "photo" ? "IMAGE" : "FILE",
          alt: ALT[kind],
        },
      ],
    },
  );

  const { files, userErrors } = data.fileCreate;
  const id = files?.[0]?.id;
  if (userErrors.length || !id) {
    throw new ShopifyError(
      userErrors.map((error) => error.message).join("; ") || "Shopify returned no file",
    );
  }
  return id;
}

type FileNode = {
  __typename: string;
  fileStatus?: string;
  alt?: string | null;
  url?: string | null;
  image?: { url: string } | null;
} | null;

const POLL_ATTEMPTS = 15;
const POLL_INTERVAL_MS = 1500;

/**
 * The public URLs of uploaded review files, once Shopify has finished with
 * them. Throws if any id isn't a review file of the kind it claims to be.
 */
export async function reviewFileUrls(
  photoIds: string[],
  videoId: string | null,
): Promise<{ photos: string[]; video: string | null }> {
  const ids = videoId ? [...photoIds, videoId] : photoIds;
  if (ids.length === 0) return { photos: [], video: null };

  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }

    const { nodes } = await admin<{ nodes: FileNode[] }>(
      /* GraphQL */ `
        query ReviewFiles($ids: [ID!]!) {
          nodes(ids: $ids) {
            __typename
            ... on MediaImage {
              fileStatus
              alt
              image {
                url
              }
            }
            ... on GenericFile {
              fileStatus
              alt
              url
            }
          }
        }
      `,
      { ids },
    );

    const urls = nodes.map((node, index) => {
      const kind: ReviewMediaKind = index < photoIds.length ? "photo" : "video";
      const type = kind === "photo" ? "MediaImage" : "GenericFile";
      if (node?.__typename !== type || node.alt !== ALT[kind] || node.fileStatus === "FAILED") {
        throw new ShopifyError(`Not a usable review ${kind}: ${ids[index]}`);
      }
      if (node.fileStatus !== "READY") return null;
      return (kind === "photo" ? node.image?.url : node.url) ?? null;
    });

    if (urls.every((url): url is string => url !== null)) {
      return {
        photos: urls.slice(0, photoIds.length),
        video: videoId ? urls[urls.length - 1] : null,
      };
    }
  }

  throw new ShopifyError("Shopify is still processing the review files");
}
