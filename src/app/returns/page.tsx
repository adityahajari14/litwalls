import type { Metadata } from "next";
import Link from "next/link";

import { ProsePage } from "@/components/ui/prose-page";
import { DAMAGE_PROOF, REPLACEMENT_WINDOW_DAYS, SUPPORT_EMAIL } from "@/lib/company";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Returns & refunds",
  description: `Damaged or misprinted orders are replaced free of charge. Send ${DAMAGE_PROOF} within ${REPLACEMENT_WINDOW_DAYS} days of delivery.`,
  alternates: { canonical: absoluteUrl("/returns") },
};

export default function ReturnsPage() {
  return (
    <ProsePage
      title="Returns & refunds"
      intro="Our policy for damaged or incorrect orders, cancellations and refunds."
      updated="2 December 2026"
    >
      <h2>Damaged, misprinted or incorrect orders</h2>
      <p>
        Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> with{" "}
        {DAMAGE_PROOF} of the problem within{" "}
        <strong>{REPLACEMENT_WINDOW_DAYS} days</strong> of delivery. We will
        reprint your poster and send you a replacement free of charge. A video
        shows both the damage and the print, which helps us approve your request
        without asking for further details.
      </p>
      <p>You do not need to return the damaged poster to us.</p>
      <p>
        If you would prefer a refund instead of a replacement, please tell us
        when you contact us.
      </p>

      <h2>Change of mind and cancellations</h2>
      <p>
        Every poster is printed to order, so we cannot accept returns for a
        change of mind.
      </p>
      <p>
        If your order has not yet been printed, we can cancel it and refund you
        in full. Printing may begin soon after an order is placed, so please
        email us as early as possible.
      </p>

      <h2>Custom posters</h2>
      <p>
        This policy also applies to{" "}
        <Link href="/custom">custom posters</Link>. We upscale uploaded images
        before printing. If an image is still too low in resolution after
        upscaling, we will contact you before printing it.
      </p>
      <p>
        If we print your image incorrectly, for example by cropping it against
        your instructions, producing clearly inaccurate colours or printing the
        wrong file, we will reprint it free of charge.
      </p>

      <h2>How refunds are paid</h2>
      <p>
        Refunds for online payments are returned to the original payment method.
        For cash on delivery orders, we will ask for your bank details and
        transfer the refund to your account.
      </p>
      <p>
        Once processed, a refund typically takes 5–7 working days to reach you,
        depending on your bank.
      </p>

      <h2>What to include in your request</h2>
      <ul>
        <li>
          <span>Your order number, found in your confirmation email.</span>
        </li>
        <li>
          <span>A short video showing the problem.</span>
        </li>
      </ul>
    </ProsePage>
  );
}
