import type { Metadata } from "next";
import Link from "next/link";

import { ProsePage } from "@/components/ui/prose-page";
import {
  LEGAL_ENTITY,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  SUPPORT_PHONE_DISPLAY,
} from "@/lib/company";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "The personal data Litwalls collects, why it is collected, who it is shared with and how you can have it deleted.",
  alternates: { canonical: absoluteUrl("/privacy") },
};

export default function PrivacyPage() {
  return (
    <ProsePage
      title="Privacy policy"
      intro="How we collect, use, share and protect your personal data."
      updated="26 December 2026"
    >
      <p>
        This policy applies to litwalls.in, which is operated by {LEGAL_ENTITY}.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li>
          <span>
            <strong>Orders:</strong> your name, email address, phone number,
            delivery address and the items purchased. We need this information
            to produce and deliver your order.
          </span>
        </li>
        <li>
          <span>
            <strong>Payments:</strong> payments are processed through Shiprocket
            Checkout or Shopify checkout and their payment partners. We receive
            your order details, payment method and payment status. We do not
            see or store your card or UPI details.
          </span>
        </li>
        <li>
          <span>
            <strong>Cash on delivery refunds:</strong> the bank details you
            provide so that we can transfer your refund.
          </span>
        </li>
        <li>
          <span>
            <strong>Customer accounts:</strong> your name, email address, saved
            address and order history, held in your Shopify customer account.
          </span>
        </li>
        <li>
          <span>
            <strong>Email subscriptions:</strong> your email address, used to
            send you your discount code and updates about new products and
            offers.
          </span>
        </li>
        <li>
          <span>
            <strong>Custom artwork:</strong> the images you upload, as described
            below.
          </span>
        </li>
        <li>
          <span>
            <strong>Website usage:</strong> pages and products viewed, searches,
            cart and checkout activity, device and browser details and your
            approximate location. We use Shopify analytics, Google Analytics and
            the Meta Pixel to understand how the website is used and to measure
            and target our advertising.
          </span>
        </li>
        <li>
          <span>
            <strong>Session recordings:</strong> we use Microsoft Clarity to
            record how visitors use the website, such as clicks, scrolling and
            the pages viewed, so we can find and fix problems. What you type
            into our forms, the photos you upload and the details in your
            account are hidden in these recordings.
          </span>
        </li>
        <li>
          <span>
            <strong>PIN code checks:</strong> the PIN code you enter, which is
            sent to Shiprocket to confirm delivery availability and timelines.
          </span>
        </li>
      </ul>

      <h2>Custom artwork</h2>
      <p>
        Images uploaded through our <Link href="/custom">custom poster page</Link>{" "}
        are stored with Shopify and are used only to produce your order.
      </p>
      <p>
        We do not sell or publish your images, use them in marketing or allow
        them to be used as training data. You may ask us to delete your images
        after your order has been delivered.
      </p>

      <h2>How we share your information</h2>
      <p>
        We print our posters ourselves. We share personal data only with the
        service providers below, and only to the extent each one requires:
      </p>
      <ul>
        <li>
          <span>
            <strong>Shopify:</strong> our store platform, which holds your
            orders, customer account and uploaded artwork and provides Shopify
            checkout.
          </span>
        </li>
        <li>
          <span>
            <strong>Shiprocket:</strong> provides our checkout and arranges
            delivery, and receives your contact details, address and order.
          </span>
        </li>
        <li>
          <span>
            <strong>Judge.me:</strong> runs our product reviews, and receives
            the name, email address and review you submit, including any photos.
            Photos and videos you add to a review are stored with Shopify and
            may be shown on the site. Your email address is not shown.
          </span>
        </li>
        <li>
          <span>
            <strong>Payment partners:</strong> including Razorpay, which process
            online payments.
          </span>
        </li>
        <li>
          <span>
            <strong>Courier partners:</strong> receive your name, address and
            phone number to deliver your parcel.
          </span>
        </li>
        <li>
          <span>
            <strong>Google and Meta:</strong> receive the website usage and
            purchase activity described above through their cookies and tags.
            When you place an order, our server also tells Meta about the
            purchase, with your email address and phone number in hashed
            (scrambled) form, so Meta can match it to the ad you came from.
          </span>
        </li>
        <li>
          <span>
            <strong>Microsoft:</strong> receives and stores the session
            recordings described above through Microsoft Clarity.
          </span>
        </li>
      </ul>
      <p>We do not sell your personal data.</p>

      <h2>Cookies</h2>
      <p>
        We use cookies to remember your cart and to keep
        you signed in. Your browser also stores your PIN code and any discount
        code you have claimed. Shopify and Shiprocket set cookies for checkout,
        Shopify, Google and Meta set cookies for analytics and advertising, and
        Microsoft Clarity sets cookies for session recordings.
      </p>
      <p>
        You can block or delete cookies in your browser settings. If you block
        all cookies, the cart and sign-in features will not work.
      </p>

      <h2>Your rights</h2>
      <p>
        You may request a copy of the personal data we hold about you, or ask us
        to correct or delete it, by emailing{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
      <p>
        We are required to retain order and tax records for the period set by
        Indian law, so invoices for completed orders cannot be deleted during
        that period.
      </p>
      <p>
        You can unsubscribe from marketing emails at any time using the link at
        the bottom of each email. This does not affect your orders.
      </p>

      <h2>Children</h2>
      <p>
        Our services are intended for people aged 18 and over. We do not
        knowingly collect personal data from anyone under 18. If you are a
        parent or guardian and believe a child has given us personal data,
        please contact us and we will delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        We may update this policy from time to time. The date at the top of this
        page shows when it was last revised. We will notify our email
        subscribers of any significant change.
      </p>

      <h2>Contact</h2>
      <p>
        For questions about this policy, contact us at{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or{" "}
        <a href={`tel:${SUPPORT_PHONE}`}>{SUPPORT_PHONE_DISPLAY}</a>. This policy
        is governed by the laws of India.
      </p>
    </ProsePage>
  );
}
