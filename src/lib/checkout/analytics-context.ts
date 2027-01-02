"use client";

import { GA_MEASUREMENT_ID } from "@/lib/analytics/google-config";
import type { MagicAnalytics } from "@/lib/checkout/razorpay-api";

function cookie(name: string): string | undefined {
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

/**
 * Attribution context for Razorpay's order call, in the formats its guide
 * shows: the raw `_ga` cookie, the raw `_ga_<id>` session cookie keyed by its
 * own name, Meta's `_fbp` / `_fbc`, and the UTM tags on this page's URL.
 * Absent is fine. (Razorpay's own Meta/GA reporting is off for this store; the
 * site reports Purchase itself.)
 */
export function analyticsContext(): MagicAnalytics {
  try {
    const measurementKey = GA_MEASUREMENT_ID?.replace(/^G-/, "");
    const sessionCookie = measurementKey ? `_ga_${measurementKey}` : undefined;
    const session = sessionCookie ? cookie(sessionCookie) : undefined;

    const params = new URLSearchParams(window.location.search);
    const utm: MagicAnalytics["utm"] = {};
    for (const key of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
    ] as const) {
      const value = params.get(key);
      if (value) utm[key] = value;
    }

    return {
      gaId: cookie("_ga"),
      gaSessionIds: sessionCookie && session ? { [sessionCookie]: session } : undefined,
      fbp: cookie("_fbp"),
      fbc: cookie("_fbc"),
      sourceUrl: window.location.href,
      landingPageUrl: window.location.href,
      userAgent: navigator.userAgent,
      utm,
    };
  } catch {
    return {};
  }
}
