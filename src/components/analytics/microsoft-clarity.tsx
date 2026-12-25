import Script from "next/script";

import { CLARITY_PROJECT_ID } from "@/lib/analytics/clarity-config";

/**
 * Microsoft Clarity base install: session recordings and heatmaps.
 *
 * Waits for the page to finish loading, and only runs on litwalls.in, so local
 * and preview testing is never recorded. It follows in-site navigation itself,
 * so nothing has to be sent on a route change.
 *
 * Whatever is on screen gets recorded. Clarity hides typed input by itself, but
 * anything we print about a customer (name, address, order) and every photo
 * they upload needs `data-clarity-mask="true"` on it or on a parent element.
 * That blanks text, image and link addresses, `title` and `alt`, but not
 * `aria-label`, and a click on a link still reports its full address: use
 * PrivateLinkButton for a link that leads to something of the customer's.
 */
export function MicrosoftClarity() {
  return (
    <Script id="ms-clarity" strategy="lazyOnload">
      {`
        if (/(^|\\.)litwalls\\.in$/.test(location.hostname)) {
          (function(c,l,a,r,i,t,y){
            c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
            t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
            y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
          })(window, document, "clarity", "script", "${CLARITY_PROJECT_ID}");
        }
      `}
    </Script>
  );
}
