import type { Metadata } from "next";

import {
  DISPATCH_DAYS,
  INSTAGRAM_URL,
  LEGAL_ENTITY,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/company";
import { DELIVERY_MAX_DAYS, DELIVERY_MIN_DAYS } from "@/lib/marketing";
import { FLAT_SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { ENTRY_PRICE } from "@/lib/pricing";
import { absoluteUrl, SITE_URL } from "@/lib/site";

export const SITE_NAME = "Litwalls";

/**
 * The OpenGraph fields every page shares.
 *
 * Next merges metadata shallowly: a page that sets `openGraph: { images }`
 * replaces the root layout's whole `openGraph` object, and product pages were
 * going out with no `og:site_name`, `og:locale` or `og:type`. Pages spread this
 * into their own `openGraph` instead of starting from nothing.
 */
export const BASE_OPEN_GRAPH = {
  type: "website",
  siteName: SITE_NAME,
  locale: "en_IN",
} as const;

/**
 * The selling points a search snippet can carry, phrased as checkable facts.
 * Built from the price and shipping constants so a price change can never
 * leave a stale figure in a meta description.
 */
export const SNIPPET_FACTS = `300gsm matte, A5 to 13×19″, from ₹${ENTRY_PRICE}. Free delivery over ₹${FREE_SHIPPING_THRESHOLD}, cash on delivery available.`;

/**
 * Text cut to fit a meta description without breaking a word.
 *
 * Product descriptions were sliced at exactly 160 characters, so search
 * results showed snippets ending "…with sharp detail and f".
 */
export function truncateText(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** A description's sentences, in order. Text with no full stop is one sentence. */
export function sentences(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.match(/.+?(?:[.!?]+(?=\s|$)|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

/**
 * A meta description built from whole sentences, never cut short.
 *
 * `parts` are in priority order. Each one that still fits in `max` is added,
 * one that doesn't is skipped (a later, shorter one can still go in), so the
 * result always ends on a full stop instead of trailing off into "…". Only
 * when even the first part is too long for `max` is it shortened, at a word.
 */
export function describeFrom(parts: string[], max = 160): string {
  const kept: string[] = [];
  let length = 0;

  for (const part of parts.map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean)) {
    const next = length + (kept.length ? 1 : 0) + part.length;
    if (next <= max) {
      kept.push(part);
      length = next;
    }
  }

  return kept.length ? kept.join(" ") : truncateText(parts.join(" "), max);
}

/** The first sentence of a description, or the whole thing if it has none. */
export function firstSentence(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const match = clean.match(/^.+?[.!?](?=\s|$)/);
  return match ? match[0] : clean;
}

/**
 * Canonical, OpenGraph and Twitter fields for a page, from one title,
 * description and path, so the three can't drift apart.
 */
export function pageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
}: {
  title: string;
  description: string;
  path: string;
  /** Skip the "| Litwalls" template, for titles that already carry the brand. */
  absoluteTitle?: boolean;
}): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: absoluteUrl(path) },
    openGraph: {
      ...BASE_OPEN_GRAPH,
      title: fullTitle,
      description,
      url: absoluteUrl(path),
      // Setting `openGraph` here replaces the inherited one wholesale, card
      // included, so the brand card from app/opengraph-image.tsx is named
      // explicitly. Callers with a better picture (a collection's poster)
      // override `images`.
      images: [BRAND_CARD],
    },
  };
}

/** The generated brand card, as an explicit OpenGraph image. */
export const BRAND_CARD = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Litwalls: 300gsm matte posters for your space",
};

/**
 * JSON-LD as a string safe to drop into a `<script>` tag.
 *
 * `JSON.stringify` leaves `<` alone, so a Shopify description containing
 * `</script>` would end the tag early. Escaping it is what the Next JSON-LD
 * guide recommends, and it is still valid JSON.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

/**
 * Who sells on this site, for search engines and AI answers.
 *
 * Deliberately no address, GSTIN or founding date: none has been published,
 * and structured data must not claim what the site doesn't show.
 */
export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": ORGANIZATION_ID,
    name: SITE_NAME,
    legalName: LEGAL_ENTITY,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/brand/logo.png"),
    description:
      "Litwalls is an Indian online poster store. It prints wall posters, split posters and custom photo prints in-house on 300gsm matte paper and delivers across India.",
    email: SUPPORT_EMAIL,
    telephone: SUPPORT_PHONE,
    sameAs: [INSTAGRAM_URL],
    areaServed: { "@type": "Country", name: "India" },
    currenciesAccepted: "INR",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SUPPORT_EMAIL,
      telephone: SUPPORT_PHONE,
      areaServed: "IN",
    },
  };
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE_NAME,
    url: absoluteUrl("/"),
    inLanguage: "en-IN",
    publisher: { "@id": ORGANIZATION_ID },
  };
}

/**
 * Delivery terms for a product offer, matching the Shipping page.
 *
 * The rate is what one item at `price` would pay on its own: free at or over
 * the threshold, the flat fee below it. Transit uses the site-wide 3–7 day
 * range rather than the metro-only figure.
 */
export function offerShippingDetails(price: number) {
  return {
    "@type": "OfferShippingDetails",
    shippingRate: {
      "@type": "MonetaryAmount",
      value: price >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE,
      currency: "INR",
    },
    shippingDestination: {
      "@type": "DefinedRegion",
      addressCountry: "IN",
    },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: {
        "@type": "QuantitativeValue",
        minValue: 0,
        maxValue: DISPATCH_DAYS,
        unitCode: "DAY",
      },
      transitTime: {
        "@type": "QuantitativeValue",
        minValue: DELIVERY_MIN_DAYS,
        maxValue: DELIVERY_MAX_DAYS,
        unitCode: "DAY",
      },
    },
  };
}
