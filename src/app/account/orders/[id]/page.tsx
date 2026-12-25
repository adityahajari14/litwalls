import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AccountShell, contactOf, firstNameOf } from "@/components/account/account-shell";
import { BuyAgainButton } from "@/components/account/buy-again-button";
import { OrderBadge, OrderSteps } from "@/components/account/order-progress";
import { PrivateLinkButton } from "@/components/account/private-link-button";
import { ArrowRightIcon, GiftIcon, TruckIcon } from "@/components/icons";
import { artworkThumbnail } from "@/lib/artwork-thumbnail";
import { getCustomer, getOrder, orderPathId, type OrderDetailLine } from "@/lib/customer-account/customer";
import { partsOf } from "@/lib/joined-lines";
import { formatMoney } from "@/lib/money";
import { GIFT_ATTRIBUTE, giftPhotos } from "@/lib/offers";
import { itemTitle, orderDate, orderProgress, paymentLabel } from "@/lib/order-status";

export const metadata: Metadata = {
  title: "Order details",
  robots: { index: false, follow: false },
};

/** The customer's own uploads on a line ("Artwork", "Artwork 2" …), in print order. */
function artworkOf(line: OrderDetailLine) {
  return linePartsOf(line).flatMap(({ attributes }) => giftPhotos({ attributes }));
}

/** What was joined into the line for checkout, or just the line (joined-lines.ts). */
function linePartsOf(line: OrderDetailLine) {
  return partsOf({ quantity: line.quantity, attributes: line.customAttributes });
}

/** Anything else the customer wrote on the line, like a note. */
function notesOf(line: OrderDetailLine) {
  const parts = linePartsOf(line);
  return parts.flatMap(({ quantity, attributes }) =>
    attributes
      .filter(
        (attribute) =>
          attribute.value &&
          !attribute.key.startsWith("_") &&
          !/^(Artwork|Crop)( \d+)?$/.test(attribute.key),
      )
      // On a joined line, how many of its copies the note is about.
      .map(({ key, value }) => ({ key, value: parts.length > 1 ? `${value} × ${quantity}` : value })),
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [customer, order] = await Promise.all([getCustomer(), getOrder(id)]);
  if (!customer) redirect("/account/login");
  if (!order) notFound();

  const fulfillments = order.fulfillments.nodes.filter((entry) => entry.status !== "CANCELLED");
  const latest = fulfillments[0];
  const progress = orderProgress({
    cancelled: Boolean(order.cancelledAt),
    fulfillment: order.fulfillmentStatus,
    shipment: latest?.latestShipmentStatus,
  });
  const tracking = fulfillments
    .flatMap((entry) => entry.trackingInformation)
    .filter((entry) => entry.url || entry.number);
  const payment = paymentLabel(order.financialStatus);
  const lines = order.lineItems.nodes;
  // Line prices are before discounts, so Items − Savings + Shipping = Total.
  const items = lines.every((line) => line.totalPrice)
    ? lines.reduce((sum, line) => sum + Number(line.totalPrice?.amount ?? 0), 0)
    : null;
  const discount = [
    ...lines.flatMap((line) => line.discountAllocations),
    ...order.shippingDiscountAllocations,
  ].reduce((sum, entry) => sum + Number(entry.allocatedAmount.amount), 0);
  const currencyCode = order.totalPrice.currencyCode;

  return (
    <AccountShell name={firstNameOf(customer)} contact={contactOf(customer)} active="orders">
      <Link
        href="/account"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-600 hover:text-ink-950"
      >
        <ArrowRightIcon className="size-3.5 rotate-180" aria-hidden="true" />
        All orders
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex flex-wrap items-center gap-3 font-display text-4xl text-ink-950">
            Order {order.name}
            <OrderBadge progress={progress} className="font-sans" />
          </h2>
          <p className="mt-1 text-sm text-ink-600">
            Placed {orderDate(order.processedAt)}
            {payment ? ` · ${payment}` : null}
          </p>
        </div>
        <BuyAgainButton orderId={orderPathId(order.id)} />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <section aria-label="Progress" className="rounded-card border border-ink-200 bg-white p-5">
            <OrderSteps progress={progress} />
            {progress.note ? <p className="mt-3 text-sm text-ink-600 first:mt-0">{progress.note}</p> : null}
            {latest?.estimatedDeliveryAt && progress.stage !== "delivered" && !order.cancelledAt ? (
              <p className="mt-3 text-sm text-ink-800">
                Expected by <strong>{orderDate(latest.estimatedDeliveryAt)}</strong>
              </p>
            ) : null}
            {tracking.length > 0 ? (
              <ul className="mt-4 grid gap-2">
                {tracking.map((entry, index) => (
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
          </section>

          <section aria-labelledby="items-heading" className="mt-8">
            <h3 id="items-heading" className="text-sm font-semibold text-ink-950">
              Items
            </h3>
            <ul className="mt-3 divide-y divide-ink-100 border-y border-ink-100">
              {order.lineItems.nodes.map((line) => {
                const gift = line.customAttributes.some((attribute) => attribute.key === GIFT_ATTRIBUTE);
                const artwork = artworkOf(line);
                const notes = notesOf(line);
                return (
                  <li key={line.id} className="flex gap-4 py-5">
                    <div className="relative size-20 shrink-0 overflow-hidden rounded-card bg-ink-100">
                      {line.image ? (
                        <Image
                          src={line.image.url}
                          alt={line.image.altText ?? line.title}
                          fill
                          sizes="5rem"
                          className="object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <p className="font-medium text-ink-900">{itemTitle(line.title)}</p>
                        <p className="text-sm font-medium text-ink-900">
                          {gift ? "Free" : line.totalPrice ? formatMoney(line.totalPrice) : null}
                        </p>
                      </div>
                      <p className="text-sm text-ink-600">
                        {[line.variantTitle && line.variantTitle !== "Default Title" ? line.variantTitle : null, `Qty ${line.quantity}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {gift ? (
                        <p className="mt-1 flex items-center gap-1 text-xs text-success">
                          <GiftIcon className="size-3.5" aria-hidden="true" />
                          Your free gift
                        </p>
                      ) : null}
                      {artwork.length > 0 ? (
                        <div className="mt-2">
                          <p className="text-xs text-ink-500">
                            {artwork.length > 1 ? `Your ${artwork.length} photos` : "Your design"}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {artwork.map((photo, index) => (
                              <PrivateLinkButton
                                key={index}
                                url={photo.url}
                                label={`Open ${artwork.length > 1 ? `photo ${index + 1}` : "your design"} full size`}
                              >
                                {/* Resized by Shopify's CDN. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={artworkThumbnail(photo.url, 120)}
                                  alt=""
                                  className="h-12 w-10 rounded-sm border border-ink-200 object-cover"
                                />
                              </PrivateLinkButton>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {notes.map((note, index) => (
                        <p key={`${note.key}-${index}`} className="mt-1 text-xs text-ink-600">
                          <span className="font-medium">{note.key}:</span> {note.value}
                        </p>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside className="grid content-start gap-4">
          <section aria-labelledby="summary-heading" className="rounded-card border border-ink-200 bg-white p-5">
            <h3 id="summary-heading" className="text-sm font-semibold text-ink-950">
              Summary
            </h3>
            <dl className="mt-3 grid gap-2 text-sm">
              {items !== null ? (
                <div className="flex justify-between gap-4 text-ink-700">
                  <dt>Items</dt>
                  <dd>{formatMoney({ amount: String(items), currencyCode })}</dd>
                </div>
              ) : null}
              {discount > 0 ? (
                <div className="flex justify-between gap-4 text-success">
                  <dt>Savings</dt>
                  <dd>−{formatMoney({ amount: String(discount), currencyCode })}</dd>
                </div>
              ) : null}
              {order.totalShipping ? (
                <div className="flex justify-between gap-4 text-ink-700">
                  <dt>Shipping and fees</dt>
                  <dd>
                    {Number(order.totalShipping.amount) > 0 ? formatMoney(order.totalShipping) : "Free"}
                  </dd>
                </div>
              ) : null}
              <div className="mt-1 flex justify-between gap-4 border-t border-ink-100 pt-3 text-base font-semibold text-ink-950">
                <dt>Total</dt>
                <dd>{formatMoney(order.totalPrice)}</dd>
              </div>
            </dl>
          </section>

          {order.shippingAddress ? (
            <section aria-labelledby="ship-heading" className="rounded-card border border-ink-200 bg-white p-5">
              <h3 id="ship-heading" className="text-sm font-semibold text-ink-950">
                Delivering to
              </h3>
              <address className="mt-2 text-sm not-italic text-ink-700">
                {order.shippingAddress.formatted.map((part, index) => (
                  <span key={index} className="block">
                    {part}
                  </span>
                ))}
              </address>
            </section>
          ) : null}
        </aside>
      </div>
    </AccountShell>
  );
}
