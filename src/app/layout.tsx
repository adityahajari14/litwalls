import type { Metadata } from "next";
import { Bebas_Neue, Inter } from "next/font/google";
import { Suspense } from "react";
import { preconnect } from "react-dom";

import { ContactClicks } from "@/components/analytics/contact-clicks";
import { GoogleAnalytics } from "@/components/analytics/google-analytics";
import { MetaPixel } from "@/components/analytics/meta-pixel";
import { MicrosoftClarity } from "@/components/analytics/microsoft-clarity";
import { ShopifyAnalytics } from "@/components/analytics/shopify-analytics";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartLoader } from "@/components/cart/cart-loader";
import { CartProvider } from "@/components/cart/cart-provider";
import { CheckoutOpening } from "@/components/checkout/checkout-opening";
import { RazorpayScript } from "@/components/checkout/razorpay-script";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { MotionEnhancements } from "@/components/motion-enhancements";
import {
  getAllCollections,
  getSplitCountsByCollection,
} from "@/lib/shopify/products";
import { BASE_OPEN_GRAPH } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const bebas = Bebas_Neue({
  variable: "--font-bebas",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Litwalls | Wall posters online in India",
    template: "%s | Litwalls",
  },
  description:
    "300gsm matte posters of everything you love. From ₹79, free delivery over ₹349, free replacement on damage.",
  applicationName: "Litwalls",
  openGraph: BASE_OPEN_GRAPH,
  // The card itself comes from app/opengraph-image.tsx; this only says which
  // shape X should render it in. Without it a share collapses to the small
  // thumbnail layout and the poster becomes a 120px square.
  twitter: {
    card: "summary_large_image",
  },
  // Proves domain ownership to Meta Business Manager — required once for the
  // pixel's domain to be verified there, unrelated to the pixel script itself.
  //
  // Google Search Console and Bing Webmaster Tools use the same mechanism.
  // Bing matters beyond Bing itself: its index is what ChatGPT search and
  // Copilot answer from.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: {
      ...(process.env.META_DOMAIN_VERIFICATION
        ? { "facebook-domain-verification": process.env.META_DOMAIN_VERIFICATION }
        : {}),
      ...(process.env.BING_SITE_VERIFICATION
        ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
        : {}),
    },
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Nearly every picture on the site comes from here.
  preconnect("https://cdn.shopify.com");

  // Match the homepage's complete collection list, including customer uploads.
  const [collections, splitCounts] = await Promise.all([
    getAllCollections(),
    // Only the split menu depends on this; the link works without it.
    getSplitCountsByCollection().catch((error) => {
      console.error("Could not load split poster collections", error);
      return {};
    }),
  ]);

  return (
    <html
      lang="en"
      className={`${inter.variable} ${bebas.variable} h-full antialiased`}
      // globals.css scrolls smoothly. Without this, Next.js animates the scroll
      // on every page change too: a product opened from far down a list showed
      // the footer first, then slid to a spot below the header.
      data-scroll-behavior="smooth"
    >
      <body className="flex min-h-full flex-col font-sans">
        {/* Thirteen tab stops — announcement bar, logo, four nav items, the
            collections submenu, three icon buttons — sit between the top of
            the page and the first product. This skips all of them. */}
        <a
          href="#main"
          className="sr-only rounded-card focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-70 focus:bg-ink-950 focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to content
        </a>
        {/* useSearchParams opts its subtree out of prerendering, so the
            boundary keeps that deopt from reaching the rest of the layout. */}
        <Suspense fallback={null}>
          <ShopifyAnalytics />
          <MetaPixel />
          <GoogleAnalytics />
          <MicrosoftClarity />
          <ContactClicks />
        </Suspense>
        <CartProvider>
          <CartLoader />
          <AnnouncementBar />
          <Header collections={collections} splitCounts={splitCounts} />
          <main id="main" className="flex flex-1 flex-col">
            {children}
          </main>
          <Footer />
          <CartDrawer />
          <RazorpayScript />
          <CheckoutOpening />
          <MotionEnhancements />
        </CartProvider>
      </body>
    </html>
  );
}
