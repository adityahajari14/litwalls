import { NextResponse } from "next/server";

import { buildLogoutUrl } from "@/lib/customer-account/oauth";
import { destroySession, getIdToken } from "@/lib/customer-account/session";
import { customerAccountConfig } from "@/lib/shopify/env";

/**
 * Signs the customer out: a form POST from the account page, never a link.
 *
 * It used to be a `<Link>` to a GET here. A Link navigates by fetching in the
 * background (and prefetches in production), and a background fetch can't
 * follow this route's redirect to Shopify's sign-out page on another domain,
 * so the click went nowhere. A form submit is a real page load that follows
 * the redirect, and 303 makes the browser GET the next page.
 */
export async function POST(request: Request) {
  const idToken = await getIdToken();
  await destroySession();

  if (!idToken) {
    return NextResponse.redirect(new URL("/", request.url), 303);
  }

  // Shopify only redirects back to a logout URI registered on the Headless
  // channel, and that is registered on the same domain as the callback
  // (https://litwalls.in), not www.litwalls.in where requests actually land.
  // Taking the domain from the configured callback keeps the two in step; the
  // apex then redirects to www as usual.
  const postLogoutRedirectUri = new URL("/", customerAccountConfig().redirectUri).toString();
  const logoutUrl = await buildLogoutUrl(idToken, postLogoutRedirectUri);

  return NextResponse.redirect(logoutUrl, 303);
}

/**
 * A plain visit doesn't sign anyone out: anything that fetches a URL (a link
 * preview, a prefetch, another site's image tag) could otherwise do it.
 */
export async function GET(request: Request) {
  return NextResponse.redirect(new URL("/account", request.url));
}
