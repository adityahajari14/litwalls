import "server-only";

import type { PurchaseShopper } from "@/lib/analytics/meta-capi";
import type { PurchaseSummary } from "@/lib/analytics/purchase";
import { getFastrrOrder, type FastrrOrder } from "@/lib/checkout/fastrr-api";
import { pincodeDeliveryEstimate } from "@/lib/marketing";
import { checkServiceability, isValidPincode, shiprocketConfigured } from "@/lib/shiprocket";
import { storefront } from "@/lib/shopify/client";

/**
 * What the confirmation page may know about an order.
 *
 * The page is reachable by anyone holding the order id in its URL, so this is
 * the whole of what it gets: money, timing and what was bought. The name,
 * phone, email and address on the Fastrr order stay on the server.
 */
export type OrderConfirmation = {
  status: "confirmed" | "unpaid";
  isCod: boolean;
  /**
   * The delivery window for the order's PIN code, worked out the same way as
   * on the product page and in the cart (cheapest courier, from Shiprocket).
   * Fastrr's own `edd` is deliberately not used: it is computed by Fastrr and
   * would give this page a different date from the rest of the site.
   */
  expectedBy: string | null;
  purchase: PurchaseSummary;
  /**
   * For Meta's Conversions API only (hashed there). Server-only: never pass
   * this to a Client Component or render it.
   */
  shopper: PurchaseShopper;
};

const VARIANT_SUMMARIES = /* GraphQL */ `
  query VariantSummaries($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        price {
          amount
        }
        product {
          title
        }
      }
    }
  }
`;

type VariantSummary = {
  id: string;
  title: string;
  price: { amount: string };
  product: { title: string };
};

/** Names and prices for the trackers. A failure here costs detail, not the page. */
async function describeItems(
  order: FastrrOrder,
): Promise<PurchaseSummary["items"]> {
  const items = order.cart_data?.items ?? [];
  const gid = (id: string) => `gid://shopify/ProductVariant/${id}`;

  let variants = new Map<string, VariantSummary>();
  try {
    const data = await storefront<{ nodes: (VariantSummary | null)[] }>(
      VARIANT_SUMMARIES,
      {
        variables: { ids: items.map((item) => gid(String(item.variant_id))) },
        revalidate: 60 * 10,
        tags: ["products"],
      },
    );
    variants = new Map(
      data.nodes
        .filter((node): node is VariantSummary => Boolean(node?.id))
        .map((node) => [node.id, node]),
    );
  } catch {
    // Fall through with ids only.
  }

  return items.map((item) => {
    const variantGid = gid(String(item.variant_id));
    const variant = variants.get(variantGid);

    return {
      variantGid,
      name: variant?.product.title ?? "Poster",
      variant: variant?.title ?? "",
      price: variant ? Number(variant.price.amount) : 0,
      quantity: item.quantity,
    };
  });
}

/** "9–11 Dec" for the order's PIN code, or null when it can't be worked out. */
async function expectedDelivery(order: FastrrOrder): Promise<string | null> {
  const pincode = order.shipping_address?.pincode?.trim() ?? "";
  if (!shiprocketConfigured() || !isValidPincode(pincode)) return null;

  try {
    const result = await checkServiceability(pincode);
    if (!result?.serviceable || !result.days) return null;
    // From when the order was placed, so reloading the page tomorrow doesn't
    // move the date.
    const placed = order.order_created_date
      ? new Date(order.order_created_date)
      : new Date();
    return pincodeDeliveryEstimate(
      result.days,
      Number.isNaN(placed.getTime()) ? new Date() : placed,
    ).range;
  } catch {
    return null;
  }
}

/** Null when Fastrr cannot be reached or has no such order. */
export async function getOrderConfirmation(
  orderId: string,
): Promise<OrderConfirmation | null> {
  let order: FastrrOrder;
  try {
    order = await getFastrrOrder(orderId);
  } catch {
    return null;
  }

  return {
    status: order.status === "SUCCESS" ? "confirmed" : "unpaid",
    isCod: order.payment_type === "CASH_ON_DELIVERY",
    expectedBy: await expectedDelivery(order),
    purchase: {
      orderId: order.order_id,
      value: Math.round((order.total_amount_payable ?? 0) * 100) / 100,
      currency: "INR",
      shipping: order.shipping_charges ?? 0,
      coupon: order.coupon_codes?.join("+") || null,
      items: order.status === "SUCCESS" ? await describeItems(order) : [],
    },
    shopper: {
      email: order.email ?? order.shipping_address?.email,
      phone: order.phone ?? order.shipping_address?.phone,
      city: order.shipping_address?.city,
      state: order.shipping_address?.state,
      pincode: order.shipping_address?.pincode,
    },
  };
}
