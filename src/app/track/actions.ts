"use server";

import { headers } from "next/headers";

import {
  lookupOrder,
  orderNumberFrom,
  phoneKey,
  type OrderLookup,
} from "@/lib/order-lookup";

export type TrackState =
  | { status: "idle" }
  | { status: "error"; message: string; field?: "order" | "phone" }
  | { status: "found"; order: OrderLookup };

/**
 * Looks after guessing: each visitor gets a handful of tries every few
 * minutes. Kept in memory, so it is per server instance rather than global,
 * enough to make guessing phone numbers slow but not a hard guarantee.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_TRIES = 8;
const tries = new Map<string, number[]>();

function allowed(visitor: string): boolean {
  const now = Date.now();
  const recent = (tries.get(visitor) ?? []).filter((at) => now - at < WINDOW_MS);
  recent.push(now);
  tries.set(visitor, recent);
  if (tries.size > 5000) tries.clear();
  return recent.length <= MAX_TRIES;
}

/** Every answer takes at least this long, found or not, so timing says nothing. */
const MIN_MS = 700;

const NOT_FOUND =
  "We couldn't find an order with that number and phone number. Check both and try again.";

export async function trackOrder(_previous: TrackState, form: FormData): Promise<TrackState> {
  const started = Date.now();
  const settle = async (state: TrackState) => {
    const wait = MIN_MS - (Date.now() - started);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    return state;
  };

  const orderInput = String(form.get("order") ?? "");
  const phoneInput = String(form.get("phone") ?? "");
  if (!orderNumberFrom(orderInput)) {
    return { status: "error", field: "order", message: "Enter your order number, like 1012." };
  }
  if (!phoneKey(phoneInput)) {
    return {
      status: "error",
      field: "phone",
      message: "Enter the 10-digit phone number you ordered with.",
    };
  }

  const list = await headers();
  const visitor = list.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowed(visitor)) {
    return settle({
      status: "error",
      message: "That's a lot of tries. Please wait a few minutes and try again.",
    });
  }

  try {
    const order = await lookupOrder(orderInput, phoneInput);
    return settle(order ? { status: "found", order } : { status: "error", message: NOT_FOUND });
  } catch (error) {
    // The error never includes what was typed.
    console.error("Order lookup failed", error instanceof Error ? error.message : error);
    return settle({
      status: "error",
      message: "We couldn't check your order just now. Please try again in a minute.",
    });
  }
}
