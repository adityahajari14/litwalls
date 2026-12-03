/**
 * A customer's uploaded artwork, resized by Shopify's CDN for a thumbnail.
 * Only the query changes, so the file that gets printed is untouched.
 */
export function artworkThumbnail(url: string, width = 240): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "cdn.shopify.com") return url;
    parsed.searchParams.set("width", String(width));
    return parsed.toString();
  } catch {
    return url;
  }
}
