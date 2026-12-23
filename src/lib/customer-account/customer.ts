import "server-only";

import { customerAccountFetch, NotAuthenticatedError } from "@/lib/customer-account/client";
import { GET_CUSTOMER, GET_ORDER, GET_PROFILE } from "@/lib/customer-account/queries";

export type OrderLineItem = {
  title: string;
  quantity: number;
  image: { url: string; altText: string | null } | null;
};

type Money = { amount: string; currencyCode: string };

export type CustomerOrder = {
  id: string;
  name: string;
  processedAt: string;
  cancelledAt: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  statusPageUrl: string;
  fulfillments: { nodes: { latestShipmentStatus: string | null }[] };
  totalPrice: Money;
  lineItems: { nodes: OrderLineItem[] };
};

export type Customer = {
  firstName: string | null;
  lastName: string | null;
  emailAddress: { emailAddress: string } | null;
  phoneNumber: { phoneNumber: string } | null;
  defaultAddress: { id: string; formatted: string[] } | null;
  orders: { nodes: CustomerOrder[] };
};

/** Returns null when signed out, rather than throwing, so pages can render a logged-out state. */
export async function getCustomer(): Promise<Customer | null> {
  try {
    const data = await customerAccountFetch<{ customer: Customer }>(GET_CUSTOMER);
    return data.customer;
  } catch (error) {
    if (error instanceof NotAuthenticatedError) return null;
    throw error;
  }
}

export type OrderDetailLine = {
  id: string;
  title: string;
  variantTitle: string | null;
  quantity: number;
  variantId: string | null;
  image: { url: string; altText: string | null } | null;
  totalPrice: Money | null;
  customAttributes: { key: string; value: string | null }[];
};

export type OrderDetail = {
  id: string;
  name: string;
  processedAt: string;
  cancelledAt: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  statusPageUrl: string;
  subtotal: Money | null;
  totalShipping: Money;
  totalPrice: Money;
  discountInformation: { totalDiscounts: Money | null } | null;
  shippingAddress: { formatted: string[] } | null;
  lineItems: { nodes: OrderDetailLine[] };
  fulfillments: {
    nodes: {
      status: string | null;
      latestShipmentStatus: string | null;
      estimatedDeliveryAt: string | null;
      trackingInformation: { company: string | null; number: string | null; url: string | null }[];
    }[];
  };
};

/** "gid://shopify/Order/123" ⇄ "123", the part that goes in the page's address. */
export function orderPathId(id: string): string {
  return id.split("/").pop() ?? id;
}

/**
 * One of the signed-in customer's orders, by the number in its page address.
 * Null when signed out, or when it isn't theirs: the Customer Account API only
 * ever returns the customer's own orders.
 */
export async function getOrder(pathId: string): Promise<OrderDetail | null> {
  if (!/^\d{1,20}$/.test(pathId)) return null;
  try {
    const data = await customerAccountFetch<{ order: OrderDetail | null }>(GET_ORDER, {
      id: `gid://shopify/Order/${pathId}`,
    });
    return data.order;
  } catch (error) {
    if (error instanceof NotAuthenticatedError) return null;
    throw error;
  }
}

export type SavedAddress = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  zoneCode: string | null;
  province: string | null;
  territoryCode: string | null;
  zip: string | null;
  phoneNumber: string | null;
  formatted: string[];
};

export type Profile = {
  firstName: string | null;
  lastName: string | null;
  emailAddress: { emailAddress: string } | null;
  phoneNumber: { phoneNumber: string } | null;
  defaultAddress: { id: string } | null;
  addresses: { nodes: SavedAddress[] };
};

/** The customer's name, contact and saved addresses. Null when signed out. */
export async function getProfile(): Promise<Profile | null> {
  try {
    const data = await customerAccountFetch<{ customer: Profile }>(GET_PROFILE);
    return data.customer;
  } catch (error) {
    if (error instanceof NotAuthenticatedError) return null;
    throw error;
  }
}
