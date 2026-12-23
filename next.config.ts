import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may put these pages in a frame, so none can lay a
          // decoy over the cart or checkout buttons (clickjacking). Razorpay
          // and Fastrr open their own frames inside our page, which this
          // does not touch.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  images: {
    // Shopify's CDN (and imgix for review photos) does the resizing, not
    // Vercel's optimizer. Vercel's quota ran out and blanked product images.
    // See src/lib/image-loader.ts.
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    // Fewer widths than the defaults (8 + 7) keep every srcset, and so every
    // page Vercel stores and sends, smaller; cards alone list 15 widths each,
    // about a quarter of a product page's HTML. Keep 384, 640 and 828: the
    // loader's pre-made artwork copies (VARIANT_WIDTHS) are those widths.
    deviceSizes: [640, 828, 1080, 1200, 1920, 2048],
    imageSizes: [96, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.shopify.com",
        pathname: "/s/files/**",
      },
      // Customer review photos from Judge.me, which serves them through imgix.
      // `pub-images.judge.me` is the vanity host on the same bucket; both are
      // allowed so a change on their side doesn't silently blank the photos.
      {
        protocol: "https",
        hostname: "judgeme-public-images.imgix.net",
      },
      {
        protocol: "https",
        hostname: "pub-images.judge.me",
      },
    ],
  },
};

export default nextConfig;
