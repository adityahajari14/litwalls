"use client";

import { isGoogleAnalyticsConfigured } from "@/lib/analytics/google-config";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import { createReadyQueue } from "@/lib/analytics/when-ready";
import type { Cart, CartLine, Product, ProductVariant } from "@/lib/shopify/types";

declare global {
  interface Window {
    dataLayer?: unknown[];
    /**
     * Installed by the base gtag.js snippet
     * (components/analytics/google-analytics.tsx). That snippet defines a stub
     * which pushes onto dataLayer before gtag/js has loaded, but the stub
     * itself can arrive after a component's mount effect. Call it through
     * whenGtagReady, which waits for it.
     */
    gtag?: (...args: unknown[]) => void;
  }
}

export const whenGtagReady = createReadyQueue(() => typeof window.gtag === "function");

function gtag(...args: unknown[]) {
  if (!isGoogleAnalyticsConfigured()) return;
  whenGtagReady(() => window.gtag?.(...args));
}

/**
 * GA4 item_id wants a short, stable SKU-like string, not the full
 * `gid://shopify/ProductVariant/123` GID. The trailing number is what Shopify's
 * own GA4 integration and Merchant Center feeds key on, so matching it here is
 * what lets GA join a storefront `add_to_cart` to a checkout `purchase`.
 */
function numericId(gid: string): string {
  return gid.split("/").pop() || gid;
}

type GaItem = {
  item_id: string;
  item_name: string;
  item_brand?: string;
  item_category?: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

function gaItem(
  product: Product,
  variant: ProductVariant | null,
  quantity = 1,
  index?: number,
): GaItem & { index?: number } {
  const price = variant?.price ?? product.priceRange.minVariantPrice;

  return {
    item_id: numericId(variant?.id ?? product.id),
    item_name: product.title,
    item_brand: product.vendor || undefined,
    item_category: product.productType || undefined,
    item_variant: variant?.title,
    price: Number(price.amount),
    quantity,
    ...(index === undefined ? {} : { index }),
  };
}

/** GA4 `view_item` — the PDP counterpart of Shopify's PRODUCT_VIEW. */
export function trackGaViewItem(product: Product, variant: ProductVariant | null) {
  const price = variant?.price ?? product.priceRange.minVariantPrice;

  gtag("event", "view_item", {
    currency: price.currencyCode,
    value: Number(price.amount),
    items: [gaItem(product, variant)],
  });
}

/**
 * GA4 `view_item_list` — a collection or search results page. `listName` is
 * what GA groups the impressions under (the collection title, or `Search: …`).
 */
export function trackGaViewItemList(products: Product[], listName: string) {
  if (products.length === 0) return;

  gtag("event", "view_item_list", {
    item_list_name: listName,
    items: products.map((product, index) => gaItem(product, null, 1, index)),
  });
}

export function trackGaAddToCart(
  product: Product,
  variant: ProductVariant | null,
  quantity: number,
) {
  const price = variant?.price ?? product.priceRange.minVariantPrice;

  gtag("event", "add_to_cart", {
    currency: price.currencyCode,
    value: Number(price.amount) * quantity,
    items: [gaItem(product, variant, quantity)],
  });
}

/** A cart line as a GA4 item. `quantity` overrides the line's own (for +/− by one). */
function gaLineItem(line: CartLine, quantity = line.quantity): GaItem {
  return {
    item_id: numericId(line.merchandise.id),
    item_name: line.merchandise.product.title,
    item_variant: line.merchandise.title,
    price: Number(line.merchandise.price.amount),
    quantity,
  };
}

function gaCartParams(cart: Cart, value = Number(cart.cost.totalAmount.amount)) {
  return {
    currency: cart.cost.totalAmount.currencyCode,
    value,
    items: cart.lines.nodes.map((line) => gaLineItem(line)),
  };
}

/**
 * GA4 `begin_checkout`, fired the moment the customer clicks Checkout, whichever
 * checkout then opens. For Magic Checkout the steps after this come from
 * Razorpay's `mx-analytics` events (lib/checkout/razorpay-checkout.ts) and the
 * `purchase` from the confirmation page. For Shopify's hosted checkout they come
 * from the Shopify custom pixel (shopify/custom-pixel.js).
 */
export function trackGaBeginCheckout(cart: Cart) {
  gtag("event", "begin_checkout", gaCartParams(cart));
}

/** GA4 `view_cart`, when the cart drawer opens on a cart with something in it. */
export function trackGaViewCart(cart: Cart) {
  if (cart.lines.nodes.length === 0) return;
  gtag("event", "view_cart", gaCartParams(cart));
}

/**
 * The +, − and remove buttons in the cart drawer. `change` is the number of
 * units added (positive) or taken away (negative).
 */
export function trackGaCartLineChange(line: CartLine, change: number) {
  if (change === 0) return;
  const quantity = Math.abs(change);
  gtag("event", change > 0 ? "add_to_cart" : "remove_from_cart", {
    currency: line.merchandise.price.currencyCode,
    value: Number(line.merchandise.price.amount) * quantity,
    items: [gaLineItem(line, quantity)],
  });
}

/** GA4 `add_shipping_info`: the shopper confirmed an address in Magic Checkout. */
export function trackGaAddShippingInfo(cart: Cart, value: number, shippingTier?: string) {
  gtag("event", "add_shipping_info", {
    ...gaCartParams(cart, value),
    ...(shippingTier ? { shipping_tier: shippingTier } : {}),
  });
}

/** GA4 `add_payment_info`: the shopper chose a payment method and tapped pay. */
export function trackGaAddPaymentInfo(cart: Cart, value: number, paymentType: string) {
  gtag("event", "add_payment_info", {
    ...gaCartParams(cart, value),
    payment_type: paymentType,
  });
}

/**
 * A GA4 event with no recommended name: Magic Checkout's `payment_failed` and
 * `checkout_abandoned`, and taps on the email / WhatsApp links. Only plain,
 * non-personal values belong in `params`.
 */
export function trackGaEvent(name: string, params: Record<string, string | number> = {}) {
  gtag("event", name, params);
}

/** GA4 `generate_lead`: an email or WhatsApp tap on the bulk-order page. */
export function trackGaGenerateLead(method: string) {
  gtag("event", "generate_lead", { method });
}

/** GA4 `search` — the storefront counterpart of Shopify's SEARCH_VIEW. */
export function trackGaSearch(term: string) {
  gtag("event", "search", { search_term: term });
}

/**
 * GA4 `purchase`: for an order placed in Magic Checkout or the Fastrr overlay. See
 * trackMetaPurchase for why this cannot double-count with the Shopify custom
 * pixel. GA dedupes on `transaction_id` on its own.
 */
export function trackGaPurchase(order: PurchaseSummary) {
  gtag("event", "purchase", {
    transaction_id: order.orderId,
    currency: order.currency,
    value: order.value,
    shipping: order.shipping,
    ...(order.coupon ? { coupon: order.coupon } : {}),
    items: order.items.map((item) => ({
      item_id: numericId(item.variantGid),
      item_name: item.name,
      item_variant: item.variant,
      price: item.price,
      quantity: item.quantity,
    })),
  });
}
