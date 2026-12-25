"use client";

import Image from "next/image";
import { useActionState, useId, useState } from "react";

import { trackOrder, type TrackState } from "@/app/track/actions";
import { fieldClass } from "@/components/account/field-class";
import { OrderBadge, OrderSteps } from "@/components/account/order-progress";
import { PrivateLinkButton } from "@/components/account/private-link-button";
import { ArrowRightIcon, GiftIcon, TruckIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { OrderLookup } from "@/lib/order-lookup";
import { itemTitle, orderDate } from "@/lib/order-status";

/**
 * Order number + phone number → where the order is. Sent as a form action,
 * so neither value ever appears in the page's address (which analytics read).
 */
export function TrackOrderForm() {
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrder, {
    status: "idle",
  });
  const id = useId();
  const error = state.status === "error" ? state : null;
  // Held here, not left to the inputs: React clears a form once its action
  // runs, and a customer who mistyped one digit shouldn't retype both.
  const [order, setOrder] = useState("");
  const [phone, setPhone] = useState("");

  return (
    <div>
      <form action={action} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" aria-busy={pending}>
        <label className="grid gap-1.5 text-sm font-medium text-ink-800" htmlFor={`${id}-order`}>
          Order number
          <input
            id={`${id}-order`}
            name="order"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 1012"
            required
            maxLength={12}
            disabled={pending}
            aria-invalid={error?.field === "order" || undefined}
            className={fieldClass}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-ink-800" htmlFor={`${id}-phone`}>
          Phone number
          <input
            id={`${id}-phone`}
            name="phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="The one you ordered with"
            required
            maxLength={20}
            disabled={pending}
            aria-invalid={error?.field === "phone" || undefined}
            className={fieldClass}
          />
        </label>
        <button type="submit" disabled={pending} className={buttonClass({ size: "lg", className: "h-12" })}>
          {pending ? "Finding your order…" : "Track order"}
          {pending ? null : <ArrowRightIcon className="size-4" aria-hidden="true" />}
        </button>
      </form>

      <div aria-live="polite">
        {error ? (
          <p role="alert" className="mt-4 text-sm text-brand-700">
            {error.message}
          </p>
        ) : null}
        {state.status === "found" ? <TrackedOrder order={state.order} /> : null}
      </div>
    </div>
  );
}

function TrackedOrder({ order }: { order: OrderLookup }) {
  return (
    <section
      aria-label="Your order"
      data-clarity-mask="true"
      className="mt-8 rounded-card border border-ink-200 bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl text-ink-950">Order {order.name}</h2>
          <p className="mt-1 text-sm text-ink-600">
            Placed {orderDate(order.placedAt)}
            {order.payment ? ` · ${order.payment}` : null}
          </p>
        </div>
        <OrderBadge progress={order.progress} />
      </div>

      <div className="mt-6">
        <OrderSteps progress={order.progress} />
        {order.progress.note ? (
          <p className="mt-3 text-sm text-ink-600">{order.progress.note}</p>
        ) : null}
        {order.estimatedDelivery && order.progress.stage !== "delivered" ? (
          <p className="mt-3 text-sm text-ink-800">
            Expected by <strong>{orderDate(order.estimatedDelivery)}</strong>
          </p>
        ) : null}
      </div>

      {order.tracking.length > 0 ? (
        <ul className="mt-6 grid gap-2">
          {order.tracking.map((entry, index) => (
            <li
              key={`${entry.number}-${index}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-ink-50 px-4 py-3 text-sm"
            >
              <span className="flex items-center gap-2 text-ink-800">
                <TruckIcon className="size-4 text-ink-500" aria-hidden="true" />
                {[entry.company, entry.number].filter(Boolean).join(" · ") || "Shipment"}
              </span>
              {entry.url ? (
                <PrivateLinkButton
                  url={entry.url}
                  className="font-medium text-brand-700 underline underline-offset-4"
                >
                  Track with courier
                </PrivateLinkButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="mt-6 divide-y divide-ink-100 border-y border-ink-100">
        {order.items.map((item, index) => (
          <li key={`${item.title}-${index}`} className="flex items-center gap-4 py-4">
            <div className="relative size-14 shrink-0 overflow-hidden rounded-card bg-ink-100">
              {item.image ? (
                <Image
                  src={item.image.url}
                  alt={item.image.altText ?? item.title}
                  fill
                  sizes="3.5rem"
                  className="object-cover"
                />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink-900">{itemTitle(item.title)}</p>
              <p className="text-sm text-ink-600">
                {[item.variant, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
              </p>
              {item.gift ? (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-success">
                  <GiftIcon className="size-3.5" aria-hidden="true" />
                  Free gift
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-4 flex items-baseline justify-between text-ink-900">
        <span className="text-sm">Order total</span>
        <strong className="text-lg">{formatMoney(order.total)}</strong>
      </p>
    </section>
  );
}
