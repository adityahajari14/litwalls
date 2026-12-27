/**
 * Marketing and conversion knobs, kept in one place so the numbers the site
 * promises can never drift apart from each other.
 *
 * Anything in here that is *asserted to the customer* — the shipping
 * threshold, the discount code, the delivery window — must match what Shopify
 * actually does. A progress bar that promises free shipping at ₹499 when the
 * shipping profile says ₹599 is worse than no progress bar at all.
 */

import { DISPATCH_DAYS } from "@/lib/company";

/**
 * Re-exported from offers.ts, which is now the single source of truth for
 * every rupee figure the site promises. Defining it in two files is how the
 * cart's progress bar and the announcement bar end up quoting different
 * thresholds — so this one only forwards.
 */
export { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { FLAT_SHIPPING_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/offers";

/**
 * Business days from dispatch to delivery. Shown as a date range on the
 * product page — a concrete date converts better than "3–5 days" because the
 * customer doesn't have to do the arithmetic to know if it beats their
 * deadline.
 */
export const DELIVERY_MIN_DAYS = 3;
export const DELIVERY_MAX_DAYS = 7;

export function amountToFreeShipping(subtotal: number) {
  return amountToMilestone(subtotal, FREE_SHIPPING_THRESHOLD);
}

/** What delivery adds at checkout, from the subtotal after discounts. 0 once it is free. */
export function deliveryFee(subtotal: number) {
  return amountToFreeShipping(subtotal) === 0 ? 0 : FLAT_SHIPPING_FEE;
}

export function freeShippingProgress(subtotal: number) {
  return milestoneProgress(subtotal, FREE_SHIPPING_THRESHOLD);
}

/**
 * How far a subtotal is from any rupee milestone — free shipping, the gift,
 * or whatever else gets measured this way. Shared so "₹120 away" always means
 * the same arithmetic regardless of which threshold it's measured against.
 */
export function amountToMilestone(subtotal: number, threshold: number) {
  return Math.max(0, threshold - subtotal);
}

export function milestoneProgress(subtotal: number, threshold: number) {
  return Math.min(1, Math.max(0, subtotal / threshold));
}

/** India has no daylight saving, so a fixed offset is exact. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const SUNDAY = 0;
const SATURDAY = 6;

/**
 * `now`, shifted so that its UTC fields read as the date in India. The server
 * runs on UTC, where an order placed just after midnight is still "yesterday".
 */
function inIndia(now: Date) {
  return new Date(now.getTime() + IST_OFFSET_MS);
}

/** Moves forward by `days`, not counting the weekdays listed in `skip`. */
function addDays(from: Date, days: number, skip: number[] = []) {
  const date = new Date(from);
  let remaining = days;

  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (!skip.includes(date.getUTCDay())) remaining -= 1;
  }

  return date;
}

/** "18–21 Jul", "29 Jul – 2 Aug", or "18 Jul" when both ends match. */
function formatRange(earliest: Date, latest: Date) {
  const day = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    timeZone: "UTC",
  });
  const dayMonth = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  if (earliest.getUTCMonth() !== latest.getUTCMonth()) {
    return `${dayMonth.format(earliest)} – ${dayMonth.format(latest)}`;
  }

  return earliest.getUTCDate() === latest.getUTCDate()
    ? dayMonth.format(latest)
    : `${day.format(earliest)}–${dayMonth.format(latest)}`;
}

/**
 * The general delivery window, used until we know the shopper's PIN code.
 * Counts working days and skips weekends, so it errs on the late side.
 */
export function deliveryEstimate(now = new Date()) {
  const today = inIndia(now);
  const weekend = [SUNDAY, SATURDAY];

  // Printing and dispatch take at least a day and at most DISPATCH_DAYS, and
  // the courier's clock only starts after that.
  return {
    range: formatRange(
      addDays(today, DELIVERY_MIN_DAYS + 1, weekend),
      addDays(today, DELIVERY_MAX_DAYS + DISPATCH_DAYS, weekend),
    ),
  };
}

/**
 * The delivery window for one PIN code, from the courier's transit time.
 *
 * Dispatch takes one to DISPATCH_DAYS days, none of them a Sunday. Transit is
 * counted in calendar days, and an arrival on a Sunday moves to Monday.
 */
export function pincodeDeliveryEstimate(transitDays: number, now = new Date()) {
  const today = inIndia(now);

  const arrival = (dispatchDays: number) => {
    const date = addDays(addDays(today, dispatchDays, [SUNDAY]), transitDays);
    return date.getUTCDay() === SUNDAY ? addDays(date, 1) : date;
  };

  return { range: formatRange(arrival(1), arrival(DISPATCH_DAYS)) };
}
