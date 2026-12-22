"use client";

import { useEffect } from "react";

import { trackGaEvent, trackGaGenerateLead } from "@/lib/analytics/google-analytics";
import { trackMetaContact, trackMetaLead } from "@/lib/analytics/meta-pixel";

/** Which kind of contact link an href is, or null for any other link. */
function contactMethod(href: string): string | null {
  if (href.startsWith("mailto:")) return "email";
  if (href.startsWith("tel:")) return "phone";
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) return "whatsapp";
  return null;
}

/**
 * Reports taps on email, WhatsApp and phone links: the contact page, the
 * footer, the bulk-order page and anywhere else they appear. One listener on
 * the document instead of a handler on every link, so a new link is covered
 * without anyone remembering to wire it.
 *
 * On the bulk-order page a tap is an enquiry, so it is a Lead (Meta) /
 * generate_lead (GA4). Elsewhere it is a Contact (Meta) / contact (GA4).
 * Nothing about the address or number itself is sent.
 */
export function ContactClicks() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!link) return;
      const method = contactMethod(link.getAttribute("href") ?? "");
      if (!method) return;

      if (window.location.pathname.startsWith("/bulk")) {
        trackMetaLead();
        trackGaGenerateLead(method);
      } else {
        trackMetaContact();
        trackGaEvent("contact", { method });
      }
    }

    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
