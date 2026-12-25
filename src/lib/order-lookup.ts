import "server-only";

import { fetchOrderPhones } from "@/lib/checkout/razorpay-api";
import { orderProgress, paymentLabel, type OrderProgress } from "@/lib/order-status";
import { GIFT_ATTRIBUTE } from "@/lib/offers";
import { admin } from "@/lib/shopify/admin";
import type { Money } from "@/lib/shopify/types";

/**
 * Finds an order from its number and the phone number it was placed with,
 * for a customer who checked out without an email and so can't sign in.
 *
 * On this store's plan the Admin API won't hand out customer contact details,
 * so the phone is checked where the checkout kept it instead: Razorpay's copy
 * of a Magic Checkout order, or the "Phone" attribute on orders from before
 * it (Shiprocket Checkout, used until December 2026). An order with neither (a shop counter sale) can't be looked up.
 *
 * What comes back is deliberately thin: progress, the items by name, the
 * total and the courier's tracking. Never an address, payment details or the
 * customer's own artwork, since order numbers are sequential and the phone
 * number is the only real secret here.
 */

export type LookupItem = {
  title: string;
  variant: string | null;
  quantity: number;
  image: { url: string; altText: string | null } | null;
  gift: boolean;
};

export type LookupTracking = { company: string | null; number: string | null; url: string | null };

export type OrderLookup = {
  name: string;
  placedAt: string;
  progress: OrderProgress;
  payment: string | null;
  total: Money;
  items: LookupItem[];
  tracking: LookupTracking[];
  estimatedDelivery: string | null;
};

const LOOKUP_ORDER = /* GraphQL */ `
  query LookupOrder($query: String!) {
    orders(first: 5, query: $query) {
      nodes {
        name
        createdAt
        cancelledAt
        displayFinancialStatus
        displayFulfillmentStatus
        customAttributes {
          key
          value
        }
        totalPriceSet {
          presentmentMoney {
            amount
            currencyCode
          }
        }
        lineItems(first: 50) {
          nodes {
            title
            variantTitle
            quantity
            image {
              url
              altText
            }
            customAttributes {
              key
            }
          }
        }
        fulfillments(first: 10) {
          createdAt
          displayStatus
          estimatedDeliveryAt
          trackingInfo {
            company
            number
            url
          }
        }
      }
    }
  }
`;

type AdminOrder = {
  name: string;
  createdAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  customAttributes: { key: string; value: string | null }[];
  totalPriceSet: { presentmentMoney: Money };
  lineItems: {
    nodes: {
      title: string;
      variantTitle: string | null;
      quantity: number;
      image: { url: string; altText: string | null } | null;
      customAttributes: { key: string }[];
    }[];
  };
  fulfillments: {
    createdAt: string;
    displayStatus: string | null;
    estimatedDeliveryAt: string | null;
    trackingInfo: LookupTracking[];
  }[];
};

/** "#1012", "1012", " 1012 " → "1012". Null when it can't be an order number. */
export function orderNumberFrom(input: string): string | null {
  const digits = input.trim().replace(/^#/, "").trim();
  return /^\d{1,9}$/.test(digits) ? digits : null;
}

/**
 * The last 10 digits, so "+91 98765 43210", "098765-43210" and "9876543210"
 * are the same number. Null when fewer than 10 digits were typed.
 */
export function phoneKey(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** The phone numbers the order was placed with, from wherever checkout kept them. */
async function orderPhones(order: AdminOrder): Promise<string[]> {
  const attribute = (key: string) =>
    order.customAttributes.find((entry) => entry.key === key)?.value ?? null;

  const phones: string[] = [];
  const notedPhone = attribute("Phone");
  if (notedPhone) phones.push(notedPhone);

  const razorpayOrder = attribute("razorpay_order_id");
  if (razorpayOrder) phones.push(...((await fetchOrderPhones(razorpayOrder)) ?? []));

  return phones;
}

export async function lookupOrder(
  orderInput: string,
  phoneInput: string,
): Promise<OrderLookup | null> {
  const number = orderNumberFrom(orderInput);
  const phone = phoneKey(phoneInput);
  if (!number || !phone) return null;

  const data = await admin<{ orders: { nodes: AdminOrder[] } }>(LOOKUP_ORDER, {
    query: `name:${number}`,
  });
  // Search can return near matches; only the exact order counts.
  const order = data.orders.nodes.find((entry) => entry.name === `#${number}`);
  if (!order) return null;

  const phones = await orderPhones(order);
  if (!phones.some((entry) => phoneKey(entry) === phone)) return null;

  const fulfillments = order.fulfillments
    .filter((entry) => entry.displayStatus !== "CANCELED")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = fulfillments[0];

  return {
    name: order.name,
    placedAt: order.createdAt,
    progress: orderProgress({
      cancelled: Boolean(order.cancelledAt),
      fulfillment: order.displayFulfillmentStatus,
      shipment: latest?.displayStatus,
    }),
    payment: paymentLabel(order.displayFinancialStatus),
    total: order.totalPriceSet.presentmentMoney,
    items: order.lineItems.nodes.map((item) => ({
      title: item.title,
      variant: item.variantTitle && item.variantTitle !== "Default Title" ? item.variantTitle : null,
      quantity: item.quantity,
      image: item.image,
      gift: item.customAttributes.some((attribute) => attribute.key === GIFT_ATTRIBUTE),
    })),
    tracking: fulfillments
      .flatMap((entry) => entry.trackingInfo)
      .filter((entry) => entry.url || entry.number),
    estimatedDelivery: latest?.estimatedDeliveryAt ?? null,
  };
}
