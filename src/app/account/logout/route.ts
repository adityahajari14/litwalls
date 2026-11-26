import { NextResponse } from "next/server";

import { buildLogoutUrl } from "@/lib/customer-account/oauth";
import { destroySession, getIdToken } from "@/lib/customer-account/session";
import { customerAccountConfig } from "@/lib/shopify/env";

export async function GET(request: Request) {
  const idToken = await getIdToken();
  await destroySession();

  if (!idToken) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Shopify only redirects back to a logout URI registered on the Headless
  // channel, and that is registered on the same domain as the callback
  // (https://litwalls.in), not www.litwalls.in where requests actually land.
  // Taking the domain from the configured callback keeps the two in step; the
  // apex then redirects to www as usual.
  const postLogoutRedirectUri = new URL("/", customerAccountConfig().redirectUri).toString();
  const logoutUrl = await buildLogoutUrl(idToken, postLogoutRedirectUri);

  return NextResponse.redirect(logoutUrl);
}
