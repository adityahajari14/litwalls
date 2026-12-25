"use client";

import { useSyncExternalStore } from "react";

import { PurchaseTracker } from "@/components/checkout/purchase-tracker";
import { CheckIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { DISPATCH_DAYS, SUPPORT_EMAIL } from "@/lib/company";
import {
  RAZORPAY_ORDER_STORAGE_KEY,
  type StoredRazorpayOrder,
} from "@/lib/checkout/razorpay-checkout";
import { formatMoney } from "@/lib/money";

/**
 * The confirmation for an order placed in Razorpay Magic Checkout.
 *
 * There is no database, so the order the server just confirmed is handed over
 * through this tab's sessionStorage. That makes the page work exactly once per
 * order, in the tab that placed it — which is all a confirmation needs. The
 * order itself lives in Shopify and in the shopper's email, not here.
 */
const noSubscription = () => () => {};

/** The stored order: undefined while rendering on the server, null when absent. */
function readOrder(): string | null {
  try {
    return sessionStorage.getItem(RAZORPAY_ORDER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function RazorpayConfirmation() {
  const raw = useSyncExternalStore(noSubscription, readOrder, () => undefined);
  const order: StoredRazorpayOrder | null | undefined =
    raw === undefined ? undefined : raw ? (JSON.parse(raw) as StoredRazorpayOrder) : null;

  if (order === undefined) return null;

  if (!order) {
    return (
      <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
        <h1 className="font-display text-4xl text-ink-950">
          We couldn’t find that order
        </h1>
        <p className="mt-3 max-w-md text-ink-600 text-pretty">
          If you’ve just paid, your order is safe — you’ll get a confirmation by
          email. For anything else, write to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
        <ButtonLink href="/products" size="lg" className="mt-8">
          Back to the posters
        </ButtonLink>
      </Container>
    );
  }

  const { purchase } = order;

  return (
    <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <PurchaseTracker purchase={purchase} />

      <span className="grid size-16 place-items-center rounded-full bg-success/10 text-success">
        <CheckIcon className="size-7" />
      </span>
      <h1 className="mt-6 font-display text-4xl text-ink-950">
        Your order is confirmed
      </h1>
      <p className="mt-3 max-w-md text-ink-600 text-pretty">
        Thank you. Your posters are printed to order and dispatched within{" "}
        {DISPATCH_DAYS} days. Tracking details follow as soon as they ship.
      </p>

      <dl className="mt-8 w-full max-w-sm divide-y divide-ink-100 rounded-card border border-ink-100 text-left text-sm">
        <div className="flex items-baseline justify-between gap-4 px-5 py-3.5">
          <dt className="text-ink-600">
            {order.isCod ? "To pay on delivery" : "Paid"}
          </dt>
          <dd className="font-semibold text-ink-950">
            {formatMoney({
              amount: String(purchase.value),
              currencyCode: purchase.currency,
            })}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 px-5 py-3.5">
          <dt className="text-ink-600">Order</dt>
          <dd className="font-mono text-xs text-ink-700" data-clarity-mask="true">{order.orderNumber}</dd>
        </div>
      </dl>

      <ButtonLink href="/products" size="lg" className="mt-8">
        Keep browsing
      </ButtonLink>
    </Container>
  );
}

/** Shown when the shopper paid but Razorpay could not be asked to create the order. */
export function RazorpayPaymentReceived({ reference }: { reference: string }) {
  return (
    <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <h1 className="font-display text-4xl text-ink-950">
        We’ve received your payment
      </h1>
      <p className="mt-3 max-w-md text-ink-600 text-pretty">
        Your order is being confirmed and we’ll email you shortly. If you don’t
        hear from us within the hour, write to{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
          {SUPPORT_EMAIL}
        </a>{" "}
        with reference <span className="font-mono text-sm" data-clarity-mask="true">{reference}</span>.
      </p>
      <ButtonLink href="/products" size="lg" className="mt-8">
        Back to the posters
      </ButtonLink>
    </Container>
  );
}
