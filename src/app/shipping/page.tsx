import type { Metadata } from "next";

import { ProsePage } from "@/components/ui/prose-page";
import {
  DAMAGE_PROOF,
  DISPATCH_DAYS,
  FLAT_SHIPPING_FEE,
  REPLACEMENT_WINDOW_DAYS,
  SUPPORT_EMAIL,
} from "@/lib/company";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/marketing";
import { COD_FEE, PREPAID_DISCOUNT_PERCENT } from "@/lib/offers";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Shipping",
  description: `Free shipping over ₹${FREE_SHIPPING_THRESHOLD}, flat ₹${FLAT_SHIPPING_FEE} below that. Dispatched within ${DISPATCH_DAYS} days, anywhere in India.`,
  alternates: { canonical: absoluteUrl("/shipping") },
};

export default function ShippingPage() {
  return (
    <ProsePage
      title="Shipping"
      intro="Shipping charges, delivery timelines and order tracking."
      updated="2 December 2026"
    >
      <h2>Shipping charges</h2>
      <ul>
        <li>
          <span>
            <strong>Free</strong> on orders over ₹{FREE_SHIPPING_THRESHOLD}.
          </span>
        </li>
        <li>
          <span>
            <strong>Flat ₹{FLAT_SHIPPING_FEE}</strong> on other orders, anywhere
            in India.
          </span>
        </li>
      </ul>
      <p>
        Online payments receive an additional {PREPAID_DISCOUNT_PERCENT}%
        discount. Cash on delivery orders carry a fee of ₹{COD_FEE}. Both are
        shown at checkout before you place your order.
      </p>

      <h2>Delivery timelines</h2>
      <p>
        Each poster is printed after you order it. Delivery time includes
        printing, dispatch and transit.
      </p>
      <ul>
        <li>
          <span>
            <strong>Printing and dispatch:</strong> up to {DISPATCH_DAYS} days
            from your order.
          </span>
        </li>
        <li>
          <span>
            <strong>Metro cities:</strong> typically 3–4 days after dispatch.
          </span>
        </li>
        <li>
          <span>
            <strong>Rest of India:</strong> typically 4–7 days after dispatch.
          </span>
        </li>
      </ul>
      <p>
        The estimate shown on our product pages includes printing and transit
        time and allows for weekends.
      </p>

      <h2>Tracking</h2>
      <p>
        We send a tracking link by email and SMS when your order is dispatched.
        You can also view your order on your <a href="/account">account page</a>.
      </p>

      <h2>Packaging</h2>
      <p>
        Posters are shipped rolled in a rigid cardboard tube to prevent creasing.
        A rolled poster normally lies flat within a day of being removed from the
        tube.
      </p>

      <h2>Where we ship</h2>
      <p>
        We currently ship within India only. For enquiries from outside India,
        email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>

      <h2>Damaged deliveries</h2>
      <p>
        If your order arrives damaged, send us {DAMAGE_PROOF} within{" "}
        {REPLACEMENT_WINDOW_DAYS} days of delivery and we will reprint and reship
        it free of charge. See our <a href="/returns">returns policy</a>.
      </p>
    </ProsePage>
  );
}
