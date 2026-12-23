import "server-only";

import { admin } from "@/lib/shopify/admin";
import { ShopifyError } from "@/lib/shopify/client";
import { FILES_API_VERSION } from "@/lib/shopify/env";

/**
 * Folders in Content → Files, so customers' uploads are easy to find in admin.
 *
 * New uploads go into `Customer uploads/<product>`. Litwalls Studio moves an
 * order's files on to `Customer uploads/Orders/Order NNNN` once it prepares the
 * order. Moving a file keeps its cdn.shopify.com address, which cart lines and
 * orders hold.
 *
 * Folders only exist from Admin API 2027-01, so these calls use that version
 * while the rest of the app stays on the one it is pinned to.
 *
 * A folder is a convenience, never a reason to lose an upload: anything that
 * goes wrong here ends with the file created at the top of Files, as before.
 */

const ROOT = "public";
export const UPLOADS_FOLDER = "Customer uploads";
const REVIEWS_FOLDER = "Review photos";

/** Product handle → its folder under Customer uploads. */
const PRODUCT_FOLDERS: Record<string, string> = {
  "custom-poster": "Custom Poster",
  "custom-split-poster": "Custom Split Poster",
  "retro-prints": "Retro Prints",
  "mini-pocket-prints-pack-of-5": "Mini Pocket Prints",
};

/** What the browser sends for photos added to the free gift. */
export const GIFT_UPLOAD_KEY = "free-gift";
const GIFT_FOLDER = "Free gift";

/**
 * The folder for an upload, from what the browser says it is for. The key is
 * looked up, never used as a name, so it can't make up folders of its own.
 */
export function uploadFolder(key: unknown): string {
  const name =
    key === GIFT_UPLOAD_KEY
      ? GIFT_FOLDER
      : typeof key === "string"
        ? PRODUCT_FOLDERS[key]
        : undefined;

  return name
    ? `${ROOT}/${UPLOADS_FOLDER}/${name}`
    : `${ROOT}/${UPLOADS_FOLDER}`;
}

export const REVIEW_PHOTOS_FOLDER = `${ROOT}/${REVIEWS_FOLDER}`;

type UserError = { code?: string | null; message: string };

type FileCreateResponse = {
  fileCreate: {
    files: { id: string }[] | null;
    userErrors: UserError[];
  };
};

const FILE_CREATE = /* GraphQL */ `
  mutation FolderFileCreate($files: [FileCreateInput!]!) {
    fileCreate(files: $files) {
      files {
        id
      }
      userErrors {
        code
        message
      }
    }
  }
`;

async function fileCreate(input: Record<string, unknown>) {
  const data = await admin<FileCreateResponse>(
    FILE_CREATE,
    { files: [input] },
    { version: FILES_API_VERSION },
  );
  return data.fileCreate;
}

/** Folders already known to exist, so each is only made once per server. */
const made = new Set<string>([ROOT]);

/**
 * Makes `path` and any missing folder above it. Shopify won't create parents
 * on its own, and a name already taken just means the folder is there.
 */
export async function ensureFolder(path: string): Promise<void> {
  if (made.has(path)) return;

  const slash = path.lastIndexOf("/");
  const parent = path.slice(0, slash);
  await ensureFolder(parent);

  const { userErrors } = await fileCreate({
    contentType: "DIRECTORY",
    filename: path.slice(slash + 1),
    parentDirectoryPath: parent,
    duplicateResolutionMode: "RAISE_ERROR",
  });

  if (userErrors.some((error) => error.code !== "FILENAME_ALREADY_EXISTS")) {
    throw new ShopifyError(
      userErrors.map((error) => error.message).join("; "),
      userErrors,
    );
  }

  made.add(path);
}

function firstId(result: FileCreateResponse["fileCreate"]): string {
  if (result.userErrors.length) {
    throw new ShopifyError(
      result.userErrors.map((error) => error.message).join("; "),
      result.userErrors,
    );
  }

  const id = result.files?.[0]?.id;
  if (!id) throw new ShopifyError("Shopify returned no file");
  return id;
}

/**
 * Creates a file in `folder`, making the folder first if it has gone missing.
 * Falls back to the top of Files, which is where uploads used to go.
 */
export async function createFileInFolder(
  input: Record<string, unknown>,
  folder: string,
): Promise<string> {
  try {
    let result = await fileCreate({ ...input, parentDirectoryPath: folder });

    if (
      result.userErrors.some((error) => error.code === "FILE_DOES_NOT_EXIST")
    ) {
      made.delete(folder);
      await ensureFolder(folder);
      result = await fileCreate({ ...input, parentDirectoryPath: folder });
    }

    return firstId(result);
  } catch (error) {
    console.error(
      `Could not create a file in ${folder}; saving it without a folder`,
      error,
    );
  }

  return firstId(await fileCreate(input));
}

/**
 * Turns a finished staged upload into a permanent file in the store.
 *
 * A staged upload on its own is a temporary object in a holding bucket: fine
 * for a few hours, gone after that. An order placed today is printed tomorrow
 * and may be reprinted next month, so the artwork has to become a real Shopify
 * file — which is also what gives it a stable cdn.shopify.com address, and puts
 * the original under Content → Files in admin for whoever does the printing.
 *
 * Shopify processes the file in the background; see getArtworkFile.
 */
export function createArtworkFile(
  resourceUrl: string,
  folder: string,
): Promise<string> {
  return createFileInFolder(
    {
      originalSource: resourceUrl,
      contentType: "IMAGE",
      alt: "Customer artwork",
    },
    folder,
  );
}
