import type { Metadata } from "next";
import Link from "next/link";

import { TrackOrderForm } from "@/components/account/track-order-form";
import { Container } from "@/components/ui/container";
import { SUPPORT_EMAIL, WHATSAPP_NUMBER } from "@/lib/company";

export const metadata: Metadata = {
  title: "Track your order",
  description: "Find your Litwalls order with its order number and your phone number.",
  // A form for one customer's order; nothing here for a search engine.
  robots: { index: false, follow: true },
};

export default function TrackPage() {
  return (
    <Container className="py-12 lg:py-16">
      <header className="max-w-2xl">
        <h1 className="font-display text-5xl text-ink-950 sm:text-6xl">Track your order</h1>
        <p className="mt-4 text-lg text-ink-600 text-pretty">
          Enter your order number and the phone number you ordered with. You&apos;ll
          find the order number, like #1012, in the confirmation message we sent.
        </p>
      </header>

      <div className="mt-10 max-w-3xl">
        <TrackOrderForm />
      </div>

      <div className="mt-12 grid max-w-3xl gap-4 sm:grid-cols-2">
        <div className="rounded-card border border-ink-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-ink-950">Ordered with an email?</h2>
          <p className="mt-1 text-sm text-ink-600">
            Sign in with it to see every order, your addresses and more.
          </p>
          <Link
            href="/account"
            className="mt-3 inline-block text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            Sign in to your account
          </Link>
        </div>
        <div className="rounded-card border border-ink-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-ink-950">Can&apos;t find it?</h2>
          <p className="mt-1 text-sm text-ink-600">
            Message us with your name and order number and we&apos;ll check for you.
          </p>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER.slice(1)}`}
              target="_blank"
              rel="noreferrer"
              className="text-brand-700 underline underline-offset-4"
            >
              WhatsApp us
            </a>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-brand-700 underline underline-offset-4">
              {SUPPORT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </Container>
  );
}
