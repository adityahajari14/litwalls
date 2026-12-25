import type { Metadata } from "next";

import {
  RazorpayConfirmation,
  RazorpayPaymentReceived,
} from "@/components/checkout/razorpay-confirmation";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SUPPORT_EMAIL } from "@/lib/company";

export const metadata: Metadata = {
  title: "Order confirmed",
  // One page per order: nothing here to index.
  robots: { index: false, follow: false },
};

/** Where a shopper lands after paying in Razorpay Magic Checkout. */
export default async function CheckoutCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ rzp?: string; ref?: string }>;
}) {
  const { rzp, ref } = await searchParams;

  // The order was confirmed by our server action in the shopper's own tab,
  // which left its summary in sessionStorage.
  if (rzp === "1") return <RazorpayConfirmation />;
  if (rzp === "pending") {
    return <RazorpayPaymentReceived reference={/^pay_[A-Za-z0-9]{6,40}$/.test(ref ?? "") ? ref! : ""} />;
  }

  return (
    <Container className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <h1 className="font-display text-4xl text-ink-950">We couldn’t find that order</h1>
      <p className="mt-3 max-w-md text-ink-600 text-pretty">
        If you’ve just paid, your order is safe. This page simply couldn’t load it. For anything
        else, write to{" "}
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
