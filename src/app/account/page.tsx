import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell, contactOf, firstNameOf } from "@/components/account/account-shell";
import { BuyAgainButton } from "@/components/account/buy-again-button";
import { OrderBadge } from "@/components/account/order-progress";
import { buttonClass, ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SUPPORT_EMAIL, SUPPORT_RESPONSE } from "@/lib/company";
import { formatMoney } from "@/lib/money";
import { getCustomer, orderPathId } from "@/lib/customer-account/customer";
import type { CustomerOrder } from "@/lib/customer-account/customer";
import { orderDate, orderProgress } from "@/lib/order-status";

export const metadata: Metadata = {
  title: "Your account",
  robots: { index: false, follow: false },
};

/** Where the order is, read the same way on every account page. */
function progressOf(order: CustomerOrder) {
  return orderProgress({
    cancelled: Boolean(order.cancelledAt),
    fulfillment: order.fulfillmentStatus,
    shipment: order.fulfillments.nodes[0]?.latestShipmentStatus,
  });
}

function OrderRow({ order }: { order: CustomerOrder }) {
  const items = order.lineItems.nodes;
  const extra = items.length > 3 ? items.length - 3 : 0;
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const href = `/account/orders/${orderPathId(order.id)}`;

  return (
    <li className="relative flex flex-col gap-4 rounded-card border border-ink-200 bg-white p-5 transition-colors hover:border-ink-400 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex shrink-0 -space-x-3">
          {items.slice(0, 3).map((item, index) => (
            <div
              key={`${item.title}-${index}`}
              className="relative size-14 overflow-hidden rounded-card bg-ink-100 ring-2 ring-white"
            >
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
          ))}
          {extra > 0 ? (
            <div className="grid size-14 place-items-center rounded-card bg-ink-100 text-xs font-medium text-ink-600 ring-2 ring-white">
              +{extra}
            </div>
          ) : null}
        </div>

        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium text-ink-900">
            {/* The whole card opens the order; the link carries its name. */}
            <Link href={href} className="after:absolute after:inset-0">
              Order {order.name}
            </Link>
            <OrderBadge progress={progressOf(order)} />
          </p>
          <p className="mt-1 text-sm text-ink-600">
            {orderDate(order.processedAt)} · {count} {count === 1 ? "item" : "items"}
          </p>
        </div>
      </div>

      <div className="relative flex items-center justify-between gap-6 sm:flex-col sm:items-end sm:gap-1.5">
        <p className="font-semibold text-ink-950">{formatMoney(order.totalPrice)}</p>
        <BuyAgainButton orderId={orderPathId(order.id)} compact />
      </div>
    </li>
  );
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ signed_in?: string }>;
}) {
  const customer = await getCustomer();

  if (!customer) {
    const { signed_in } = await searchParams;

    // Signed-out visitors go straight to Shopify's sign-in; there is no
    // in-between page. The one exception is the return from a sign-in that
    // didn't stick: Shopify would complete a fresh sign-in instantly and send
    // them back here, so redirecting again would loop. Say so instead.
    if (!signed_in) redirect("/account/login");

    return (
      <Container className="py-12 lg:py-16">
        <div className="max-w-2xl">
          <h1 className="font-display text-5xl text-ink-950 sm:text-6xl">
            Couldn&apos;t sign you in
          </h1>
          <p className="mt-4 text-lg text-ink-600 text-pretty">
            Shopify confirmed your email, but we couldn&apos;t open your account
            on this device. Make sure cookies are allowed for litwalls.in and
            try again. If it keeps happening, email {SUPPORT_EMAIL} and a human
            replies {SUPPORT_RESPONSE}.
          </p>
          {/* A plain link: a prefetch of this route would start a new sign-in. */}
          <a href="/account/login" className={buttonClass({ size: "lg", className: "mt-6" })}>
            Try again
          </a>
        </div>
      </Container>
    );
  }

  const orders = customer.orders.nodes;

  return (
    <AccountShell name={firstNameOf(customer)} contact={contactOf(customer)} active="orders">
      <section aria-labelledby="orders-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="orders-heading" className="font-display text-3xl text-ink-950">
            Your orders
          </h2>
          {orders.length > 0 ? (
            <p className="text-sm text-ink-600">
              {orders.length === 20 ? "Your 20 most recent" : `${orders.length} ${orders.length === 1 ? "order" : "orders"}`}
            </p>
          ) : null}
        </div>

        {orders.length === 0 ? (
          <div className="mt-6 rounded-card border border-dashed border-ink-300 p-8 text-center">
            <p className="font-medium text-ink-900">No orders yet</p>
            <p className="mt-1 text-sm text-ink-600">
              Ordered with only a phone number? Find it with{" "}
              <Link href="/track" className="font-medium text-brand-700 underline underline-offset-4">
                order tracking
              </Link>
              .
            </p>
            <ButtonLink href="/products" className="mt-5">
              Browse posters
            </ButtonLink>
          </div>
        ) : (
          <>
            <ul className="mt-5 grid gap-3">
              {orders.map((order) => (
                <OrderRow key={order.id} order={order} />
              ))}
            </ul>
            <p className="mt-4 text-sm text-ink-600">
              Missing an order you placed with only a phone number?{" "}
              <Link href="/track" className="font-medium text-brand-700 underline underline-offset-4">
                Track it here
              </Link>
              .
            </p>
          </>
        )}
      </section>
    </AccountShell>
  );
}
