"use client";

import Script from "next/script";

import { META_PIXEL_ID, isMetaPixelConfigured } from "@/lib/analytics/meta-config";

/**
 * Meta Pixel base install — renders nothing itself beyond the script and its
 * <noscript> fallback.
 *
 * Page views: the inline `fbq('track', 'PageView')` below sends the first one.
 * Every navigation after that is sent by fbevents itself, which watches
 * pushState / replaceState and fires a PageView when the URL changes. It must
 * be left on (no `fbq.disablePushState = true`): fbevents drops any further
 * `fbq('track', 'PageView')` call for a pixel that has already sent one,
 * unless it comes from that history watcher. From 2026-12-17 to 2026-12-23 the
 * watcher was off and this component sent its own PageView per route, and
 * Meta silently dropped every one of them (seen in Events Manager → Test
 * events, and in fbevents' `allowDuplicatePageViews` check).
 *
 * Deliberately unconditional: unlike ShopifyAnalytics, this does not check
 * HAS_USER_CONSENT. If that needs to change, gate the whole component here
 * (return null before rendering Script) rather than inside meta-pixel.ts,
 * so there is exactly one place that decides whether Meta ever loads at all.
 */
export function MetaPixel() {
  if (!isMetaPixelConfigured()) return null;

  return (
    <>
      <Script id="meta-pixel-base" strategy="afterInteractive">
        {`
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;
          // fbevents.js (100KB) is fetched once the page has loaded. Until then
          // fbq only queues, and the library replays the queue on arrival.
          var go=function(){(b.head||b.documentElement).appendChild(t)};
          if(b.readyState==='complete'){setTimeout(go,0)}
          else{f.addEventListener('load',function(){setTimeout(go,0)})}}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '${META_PIXEL_ID}');
          fbq('track', 'PageView');
        `}
      </Script>

      {/* Fallback for the ~0% of traffic with JS disabled; Meta's own base
          code ships this alongside the script, not as a substitute for it. */}
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
