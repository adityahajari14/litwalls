import type { Metadata } from "next";
import Link from "next/link";

import { ProsePage } from "@/components/ui/prose-page";
import {
  LEGAL_ENTITY,
  REPLACEMENT_WINDOW_DAYS,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  SUPPORT_PHONE_DISPLAY,
} from "@/lib/company";
import { COD_FEE, PREPAID_DISCOUNT_PERCENT } from "@/lib/offers";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of service",
  description:
    "The terms that apply when you buy from Litwalls, including orders, pricing, custom artwork and liability.",
  alternates: { canonical: absoluteUrl("/terms") },
};

export default function TermsPage() {
  return (
    <ProsePage
      title="Terms of service"
      intro="The terms that apply when you purchase from Litwalls."
      updated="2 December 2026"
    >
      <p>
        This website is operated by {LEGAL_ENTITY}. By placing an order on
        litwalls.in, you agree to these terms.
      </p>

      <h2>Orders</h2>
      <p>
        An order is an offer to buy, which we accept when we dispatch it. Before
        dispatch, we may decline an order if the price was listed incorrectly,
        if we are unable to print it or if we suspect fraud. If we decline an
        order you have paid for, you will receive a full refund.
      </p>

      <h2>Pricing and payment</h2>
      <p>
        All prices are in Indian rupees. Shipping charges are shown at checkout
        and are described on our <Link href="/shipping">shipping page</Link>.
      </p>
      <p>
        You can pay online, or by cash on delivery where checkout offers it.
        Online payments receive an additional {PREPAID_DISCOUNT_PERCENT}%
        discount. Cash on delivery orders carry a fee of ₹{COD_FEE}.
      </p>
      <p>
        If a product is listed at an obviously incorrect price, we will contact
        you before dispatch. You may then pay the correct price or receive a full
        refund.
      </p>

      <h2>Custom artwork</h2>
      <p>
        By uploading an image to our{" "}
        <Link href="/custom">custom poster page</Link>, you confirm that{" "}
        <strong>you have the right to print it</strong>, either because you own
        it or because you have the owner&apos;s permission.
      </p>
      <p>
        We do not verify ownership of uploaded images. You are responsible for
        any claim brought by a third party arising from the printing of material
        you uploaded without the necessary rights.
      </p>
      <p>
        We may refuse to print material that is unlawful, hateful or sexually
        explicit, and will refund you in full if we do.
      </p>
      <p>
        Uploading an image gives us permission to print it for your order only.
        You retain all rights you hold in it.
      </p>

      <h2>Intellectual property</h2>
      <p>
        The website, our photography and our original design work belong to
        Litwalls. Buying a poster does not give you the right to reproduce or
        resell its design.
      </p>

      <h2>Colour and print quality</h2>
      <p>
        Colours on a screen differ from colours printed on paper. Minor
        variation between the two is normal and is not considered a defect.
      </p>
      <p>
        A clear printing fault, such as banding, streaking, incorrect cropping
        or the wrong image, is a defect and will be reprinted free of charge.
        See our <Link href="/returns">returns policy</Link>.
      </p>

      <h2>Returns</h2>
      <p>
        Damaged or misprinted posters are replaced free of charge when reported
        within {REPLACEMENT_WINDOW_DAYS} days of delivery. As every poster is
        printed to order, we cannot accept returns for a change of mind once
        printing has started. The full{" "}
        <Link href="/returns">returns policy</Link> forms part of these terms.
      </p>

      <h2>Liability</h2>
      <p>
        If there is a fault with your order, we will reprint, reship or refund
        it. Our liability is limited to the value of the order.
      </p>
      <p>
        Nothing in these terms limits any right you have under Indian consumer
        law that cannot be limited by contract.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by Indian law, and the courts of India have
        jurisdiction over any dispute.
      </p>

      <h2>Contact</h2>
      <p>
        For questions about these terms, contact us at{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or{" "}
        <a href={`tel:${SUPPORT_PHONE}`}>{SUPPORT_PHONE_DISPLAY}</a>.
      </p>
    </ProsePage>
  );
}
