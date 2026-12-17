import Link from "next/link";

import { JsonLd } from "@/components/json-ld";
import { Accordion, type AccordionItem } from "@/components/ui/accordion";
import {
  BULK_MIN_QUANTITY,
  DAMAGE_PROOF_SENTENCE,
  DISPATCH_DAYS,
  REPLACEMENT_WINDOW_DAYS,
  SUPPORT_EMAIL,
  SUPPORT_RESPONSE,
} from "@/lib/company";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import {
  bundleFreeCount,
  COD_FEE,
  FIRST_ORDER_CODE,
  FIRST_ORDER_DISCOUNT,
  FIRST_ORDER_MINIMUM,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  GIFT_DESCRIPTION,
  GIFT_THRESHOLD,
  PREPAID_DISCOUNT_PERCENT,
  SINGLE_BUNDLES,
  SPLIT_BUNDLES,
} from "@/lib/offers";

const FAQS: AccordionItem[] = [
  {
    question: "What paper do you print on?",
    answer:
      "Every poster is printed on 300gsm matte paper. It's thick enough to hang without curling, and the matte finish means no glare from lamps or windows, unlike the thinner stock many low-cost prints use.",
  },
  {
    question: "What sizes are available, and how do I choose?",
    answer:
      "A5 (148×210mm) suits a desk or a gallery cluster. A4 (210×297mm) is the safe default for most walls. A3 (297×420mm) is the statement size. Pick it if the poster is going above a bed or sofa. 13″×19″ is the largest we print. Split posters spread one image across three panels for a wider wall.",
  },
  {
    question: "How long does delivery take?",
    answer:
      `Printing and dispatch take up to ${DISPATCH_DAYS} days. After dispatch, metro cities usually receive in 3–4 days and the rest of India in 4–7 days. You'll get a tracking link by SMS and email as soon as it ships.`,
  },
  {
    question: "How much is delivery?",
    answer:
      `Free on orders over ₹${FREE_SHIPPING_THRESHOLD}. Below that it's a flat ₹${FLAT_SHIPPING_FEE} anywhere in India. Cash on delivery adds a ₹${COD_FEE} fee, and paying online gets you an extra ${PREPAID_DISCOUNT_PERCENT}% off. Both show at checkout before you order.`,
  },
  {
    question: "What offers can I use?",
    answer:
      `On single posters, including custom ones, buy ${SINGLE_BUNDLES.map((b) => `${b.pay} and get ${bundleFreeCount(b)} free`).join(", buy ")}, and mix and match any design. On split-in-3 sets, buy ${SPLIT_BUNDLES.map((b) => `${b.pay} and get ${bundleFreeCount(b)} free`).join(", or buy ")}. Orders over ₹${FIRST_ORDER_MINIMUM} qualify for ₹${FIRST_ORDER_DISCOUNT} off with code ${FIRST_ORDER_CODE}; enter it at checkout. Orders of ₹${GIFT_THRESHOLD} or more also receive ${GIFT_DESCRIPTION}, free, on top of a bundle discount or ${FIRST_ORDER_CODE}. The ₹${GIFT_THRESHOLD} is counted on what you pay after bundle discounts. Pick a pack and add 5 photos, one for each print, in the cart. One free pack per order.`,
  },
  {
    question: "What if my poster arrives damaged or blurred?",
    answer:
      `${DAMAGE_PROOF_SENTENCE} of the print within ${REPLACEMENT_WINDOW_DAYS} days and we'll ship a replacement, free. You keep the original, and there's no return shipping required. We ask for a video rather than a photo because it lets us approve the replacement immediately, without back and forth. Posters are shipped rolled in a rigid tube, so damage is rare, but it can still happen in transit.`,
  },
  {
    question: "Can I print my own photo or design?",
    answer:
      `Yes. Upload your artwork on our Custom page and we'll print it as a single poster, a three-panel split poster, mini pocket prints or retro prints. Mini prints start at ₹99 for a pack of 5. You can crop and preview your artwork for the size you choose before you order.`,
  },
  {
    question: "Do you do bulk or corporate orders?",
    // The plain-text twin of the rich answer below, for the FAQ schema.
    answer: `Yes. Bulk orders start at ${BULK_MIN_QUANTITY} posters. Choose from our catalogue or use your own artwork, and request a quote on WhatsApp or by email from our bulk orders page.`,
    content: (
      <p className="text-ink-600 text-pretty">
        Yes. Bulk orders start at {BULK_MIN_QUANTITY} posters. Choose from our
        catalogue or use your own artwork. Request a quote on{" "}
        <Link href="/bulk#quote-details" className="font-medium text-brand-700 underline underline-offset-4">
          WhatsApp or by email
        </Link>.
      </p>
    ),
  },
];

/**
 * The same questions as structured data. Google only shows FAQ rich results
 * for a few kinds of site now, but AI answer engines read FAQPage markup to
 * answer "how long does delivery take" style questions about a shop. Every
 * answer here is the visible text, word for word.
 */
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.filter((item) => item.answer).map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
};

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-24 bg-paper py-10 sm:py-14 lg:py-20">
      <JsonLd data={faqSchema} />
      <Container>
        <div className="reveal grid gap-7 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <div className="min-w-0">
            <SectionHeading title="FAQ" />
            <p className="mt-3 text-sm leading-relaxed text-ink-600 text-pretty sm:text-base">
              Have a question we haven&apos;t covered? Email{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-medium text-brand-600 underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>{" "}
              and a real person will reply {SUPPORT_RESPONSE}.
            </p>
          </div>

          <Accordion items={FAQS} />
        </div>
      </Container>
    </section>
  );
}
