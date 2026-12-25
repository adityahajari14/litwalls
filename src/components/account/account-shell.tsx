import Link from "next/link";

import { ChatIcon, ReturnIcon, TruckIcon } from "@/components/icons";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/cn";
import {
  REPLACEMENT_WINDOW_DAYS,
  SUPPORT_EMAIL,
  WHATSAPP_NUMBER,
} from "@/lib/company";

export type AccountTab = "orders" | "addresses" | "profile";

const TABS: { tab: AccountTab; label: string; href: string }[] = [
  { tab: "orders", label: "Orders", href: "/account" },
  { tab: "addresses", label: "Addresses", href: "/account/addresses" },
  { tab: "profile", label: "Profile", href: "/account/profile" },
];

/**
 * The frame every signed-in account page shares: who is signed in, a way out,
 * the three sections, and help at the bottom.
 */
export function AccountShell({
  name,
  contact,
  active,
  children,
}: {
  name: string | null;
  /** The email they sign in with, or their phone when there's no email. */
  contact: string | null;
  active: AccountTab | null;
  children: React.ReactNode;
}) {
  return (
    <Container className="py-12 lg:py-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0" data-clarity-mask="true">
          <p className="text-sm font-medium text-brand-700">Your account</p>
          <h1 className="mt-1 font-display text-5xl text-ink-950 sm:text-6xl">
            {name ? `Hi, ${name}` : "Welcome back"}
          </h1>
          {contact ? <p className="mt-2 break-all text-ink-600">{contact}</p> : null}
        </div>
        {/* A form, not a link: see app/account/logout/route.ts. */}
        <form action="/account/logout" method="post">
          <button
            type="submit"
            className="h-10 rounded-card border border-ink-200 px-4 text-sm font-medium text-ink-700 transition-colors hover:border-ink-950 hover:text-ink-950"
          >
            Sign out
          </button>
        </form>
      </header>

      <nav aria-label="Account" className="mt-8 border-b border-ink-200">
        <ul className="-mb-px flex gap-6 overflow-x-auto">
          {TABS.map((entry) => (
            <li key={entry.tab}>
              <Link
                href={entry.href}
                aria-current={entry.tab === active ? "page" : undefined}
                className={cn(
                  "inline-block border-b-2 py-3 text-sm font-medium whitespace-nowrap transition-colors",
                  entry.tab === active
                    ? "border-brand-500 text-ink-950"
                    : "border-transparent text-ink-600 hover:text-ink-950",
                )}
              >
                {entry.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Orders, addresses and profile: hidden from Clarity recordings. */}
      <div className="mt-8" data-clarity-mask="true">{children}</div>

      <section aria-labelledby="account-help" className="mt-16">
        <h2 id="account-help" className="font-display text-3xl text-ink-950">
          Need a hand?
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-3">
          <li className="rounded-card border border-ink-200 bg-white p-5">
            <ChatIcon className="size-5 text-brand-600" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-ink-950">Talk to us</h3>
            <p className="mt-1 text-sm text-ink-600">
              A question about an order, a size or a custom print.
            </p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER.slice(1)}`}
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 underline underline-offset-4"
              >
                WhatsApp
              </a>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-brand-700 underline underline-offset-4">
                Email
              </a>
            </p>
          </li>
          <li className="rounded-card border border-ink-200 bg-white p-5">
            <ReturnIcon className="size-5 text-brand-600" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-ink-950">Damaged or wrong print?</h3>
            <p className="mt-1 text-sm text-ink-600">
              We replace it free within {REPLACEMENT_WINDOW_DAYS} days of delivery.
            </p>
            <Link href="/returns" className="mt-3 inline-block text-sm font-medium text-brand-700 underline underline-offset-4">
              How replacements work
            </Link>
          </li>
          <li className="rounded-card border border-ink-200 bg-white p-5">
            <TruckIcon className="size-5 text-brand-600" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-ink-950">Shipping</h3>
            <p className="mt-1 text-sm text-ink-600">
              Charges, delivery times, and tracking an order without signing in.
            </p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
              <Link href="/shipping" className="text-brand-700 underline underline-offset-4">
                Shipping info
              </Link>
              <Link href="/track" className="text-brand-700 underline underline-offset-4">
                Track an order
              </Link>
            </p>
          </li>
        </ul>
      </section>
    </Container>
  );
}

/** Their first name, or null; for the greeting. */
export function firstNameOf(customer: { firstName: string | null }): string | null {
  return customer.firstName?.trim() || null;
}

/** The email they sign in with, else their phone. */
export function contactOf(customer: {
  emailAddress: { emailAddress: string } | null;
  phoneNumber: { phoneNumber: string } | null;
}): string | null {
  return customer.emailAddress?.emailAddress ?? customer.phoneNumber?.phoneNumber ?? null;
}
