"use client";

import Script from "next/script";
import { useEffect } from "react";

import { primeGaLinker } from "@/lib/analytics/ga-linker";
import {
  GA_MEASUREMENT_ID,
  isGoogleAnalyticsConfigured,
} from "@/lib/analytics/google-config";

/**
 * Google Analytics 4 base install (gtag.js) — renders the loader script and
 * its inline bootstrap, nothing visible.
 *
 * Page views: `gtag('config', ...)` below sends the first one. Every
 * navigation after that is sent by GA itself: the stream's enhanced
 * measurement has "Page changes based on browser history events" on (GA Admin
 * → Data streams → Lit Walls → Enhanced measurement → Page views → advanced).
 * This component used to send its own page_view on each route change as well,
 * and that counted every in-site navigation twice (seen 2026-12-22). If that
 * setting is ever turned off, route changes stop being counted.
 *
 * Deliberately unconditional, like MetaPixel and unlike ShopifyAnalytics: it
 * does not check HAS_USER_CONSENT. To gate it, return null before rendering
 * Script here rather than inside google-analytics.ts, so there is exactly one
 * place that decides whether GA ever loads at all.
 */
export function GoogleAnalytics() {
  // Grab the GA client/session ids once gtag has loaded so the checkout links
  // can carry them across to Shopify's domain. See lib/analytics/ga-linker.ts.
  useEffect(() => {
    primeGaLinker();
  }, []);

  if (!isGoogleAnalyticsConfigured()) return null;

  return (
    <>
      {/* The 180KB library waits for the page to finish loading. The small
          bootstrap below does not: it defines `gtag` and queues every call on
          `dataLayer`, and the library replays that queue when it arrives, so
          nothing that happens in the meantime is lost. */}
      <Script
        id="ga-loader"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="lazyOnload"
      />
      <Script id="ga-base" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
}
