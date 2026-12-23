/**
 * An order's progress in the customer's words, shared by the account pages
 * (Customer Account API) and the order lookup (Admin API). The two APIs name
 * statuses with the same enum values, so one reading serves both.
 */

import { DISPATCH_DAYS } from "@/lib/company";

export type OrderStage = "confirmed" | "printing" | "shipped" | "delivered";

export const ORDER_STAGES: { stage: OrderStage; label: string }[] = [
  { stage: "confirmed", label: "Confirmed" },
  { stage: "printing", label: "Printing" },
  { stage: "shipped", label: "Shipped" },
  { stage: "delivered", label: "Delivered" },
];

export type OrderProgress = {
  /** One or two words for a badge. */
  label: string;
  /** Where it is on ORDER_STAGES; null when it has left that path (cancelled). */
  stage: OrderStage | null;
  tone: "progress" | "done" | "cancelled" | "attention";
  /** One sentence under the badge, when there is something worth saying. */
  note: string | null;
};

const IN_TRANSIT = new Set(["IN_TRANSIT", "DELAYED", "CONFIRMED", "LABEL_PRINTED", "LABEL_PURCHASED", "READY_FOR_PICKUP", "PICKED_UP", "CARRIER_PICKED_UP"]);

export function orderProgress({
  cancelled,
  fulfillment,
  shipment,
}: {
  cancelled: boolean;
  /** The order's fulfillment status: FULFILLED, UNFULFILLED, PARTIALLY_FULFILLED … */
  fulfillment: string | null | undefined;
  /** The latest shipment event, if the courier reported one: IN_TRANSIT, DELIVERED … */
  shipment: string | null | undefined;
}): OrderProgress {
  if (cancelled) {
    return {
      label: "Cancelled",
      stage: null,
      tone: "cancelled",
      note: "This order was cancelled, so it won't be printed or shipped. Questions about a refund? Message us below.",
    };
  }

  switch (shipment) {
    case "DELIVERED":
      return { label: "Delivered", stage: "delivered", tone: "done", note: null };
    case "OUT_FOR_DELIVERY":
      return {
        label: "Out for delivery",
        stage: "shipped",
        tone: "progress",
        note: "It should reach you today.",
      };
    case "ATTEMPTED_DELIVERY":
      return {
        label: "Delivery attempted",
        stage: "shipped",
        tone: "attention",
        note: "The courier tried to deliver it. They'll try again, or contact them with the tracking link.",
      };
    case "FAILURE":
      return {
        label: "Delivery problem",
        stage: "shipped",
        tone: "attention",
        note: "The courier reported a problem. Message us and we'll sort it out.",
      };
  }

  if (fulfillment === "FULFILLED" || (shipment && IN_TRANSIT.has(shipment))) {
    return { label: "Shipped", stage: "shipped", tone: "progress", note: null };
  }
  if (fulfillment === "PARTIALLY_FULFILLED") {
    return {
      label: "Partly shipped",
      stage: "shipped",
      tone: "progress",
      note: "Part of your order is on its way; the rest follows soon.",
    };
  }
  if (fulfillment === "IN_PROGRESS") {
    return { label: "Printing", stage: "printing", tone: "progress", note: null };
  }
  // Unfulfilled, or on hold while a cash on delivery order is confirmed: to
  // the customer, both are an order we have and are about to print.
  return {
    label: "Confirmed",
    stage: "confirmed",
    tone: "progress",
    note: `We print every order fresh and ship within ${DISPATCH_DAYS} working days.`,
  };
}

/** How the order is being paid for, in a few words. */
export function paymentLabel(financialStatus: string | null | undefined): string | null {
  switch (financialStatus) {
    case "PAID":
      return "Paid";
    case "PENDING":
    case "AUTHORIZED":
      return "Pay on delivery";
    case "PARTIALLY_PAID":
      return "Partly paid";
    case "REFUNDED":
      return "Refunded";
    case "PARTIALLY_REFUNDED":
      return "Partly refunded";
    case "VOIDED":
      return "Payment cancelled";
    default:
      return null;
  }
}

/** "Ferrari F1 #01 | F1 Posters" → "Ferrari F1 #01", as the cart shows it. */
export function itemTitle(title: string): string {
  return title.split("|")[0].trim() || title;
}

/** "24 Dec 2026". */
export function orderDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}
