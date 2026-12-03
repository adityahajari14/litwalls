import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { ArrowRightIcon, ChatIcon, CheckIcon, ImageIcon, MailIcon, UploadIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { BULK_MIN_QUANTITY, BULK_WHATSAPP_NUMBER, SUPPORT_EMAIL } from "@/lib/company";
import { priceGroup } from "@/lib/pricing";
import { absoluteUrl } from "@/lib/site";
import styles from "./bulk.module.css";

const ENQUIRY_DETAILS = [
  { label: "Quantity and size", hint: "An estimate is fine if you’re still planning." },
  { label: "Designs or artwork", hint: "Share links to catalogue designs or tell us about your files." },
  { label: "Delivery postcode and date", hint: "Include the date you need the prints in hand." },
];

const enquiryBody = [
  "Hi Litwalls,",
  "",
  "I'd like a quote for a bulk poster order.",
  "",
  ...ENQUIRY_DETAILS.map(({ label }) => label + ": "),
].join("\r\n");

const emailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Bulk poster enquiry")}&body=${encodeURIComponent(enquiryBody)}`;
const whatsappHref = `https://wa.me/${BULK_WHATSAPP_NUMBER.slice(1)}?text=${encodeURIComponent(enquiryBody)}`;
const posterSizes = priceGroup("poster")?.tiers.map(({ label }) => label).join(" · ");

export const metadata: Metadata = {
  title: "Bulk & corporate orders",
  description: `Request a quote for ${BULK_MIN_QUANTITY} posters or more. Choose designs from the Litwalls catalogue or print your own artwork in any size we offer online.`,
  alternates: { canonical: absoluteUrl("/bulk") },
};

export default function BulkPage() {
  return (
    <Container className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>For businesses and events</p>
          <h1>Bulk <span>poster orders.</span></h1>
          <p className={styles.intro}>
            Ordering <strong>{BULK_MIN_QUANTITY} posters or more</strong> for your
            café, office, or event? Choose designs from our catalogue or send
            us your own artwork for a quote.
          </p>
          <div className={styles.heroActions}>
            <ButtonLink href={whatsappHref} className={styles.quoteButton}>
              <ChatIcon className="size-4 shrink-0" aria-hidden="true" /> WhatsApp us
            </ButtonLink>
            <ButtonLink href={emailHref} variant="ghost" className={styles.emailButton}>
              <MailIcon className="size-4 shrink-0" aria-hidden="true" /> Email us
            </ButtonLink>
            <Link href="#quote-details" className={styles.textLink}>What to include</Link>
          </div>
        </div>
        <picture className={styles.heroImage}>
          <source media="(max-width: 639px)" srcSet="/brand/bulk-print-stacks-mobile.webp" />
          <Image
            src="/brand/bulk-print-stacks.webp"
            alt="Stacks of matte prints showing catalogue poster designs"
            fill
            loading="eager"
            fetchPriority="high"
            unoptimized
          />
        </picture>
      </header>

      <section className={styles.options} aria-labelledby="options-title">
        <h2 id="options-title">What we can print.</h2>
        <div className={`reveal-stagger ${styles.optionGrid}`}>
          <div className={styles.option}>
            <ImageIcon className={styles.optionIcon} aria-hidden="true" />
            <div>
              <h3>Catalogue posters</h3>
              <p>
                Browse our collections and send us links to the designs
                you’re interested in. Include the quantity of each design
                so we can quote for the full order.
              </p>
              <Link href="/collections" className={styles.textLink}>
                Browse collections <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className={styles.option}>
            <UploadIcon className={styles.optionIcon} aria-hidden="true" />
            <div>
              <h3>Your own artwork</h3>
              <p>
                Tell us about your artwork, event graphics, or team photos.
                Share the files if they’re ready so we can check the size
                and format before printing.
              </p>
              <Link href="/custom" className={styles.textLink}>
                Explore custom prints <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
        <div className={styles.sizes}>
          <p>All poster sizes listed on the website are available for bulk orders.</p>
          {posterSizes ? <p><strong>Standard poster sizes</strong> <span>{posterSizes}</span></p> : null}
        </div>
      </section>

      <section id="quote-details" className={`reveal ${styles.quotePanel}`} aria-labelledby="quote-title">
        <div className={styles.quoteCopy}>
          <h2 id="quote-title">Let’s plan your order.</h2>
          <p>
            We’ll price your quote based on the quantity, sizes, artwork, and
            delivery location. You’ll know the total before you place your order.
          </p>
          <ul className={styles.contactLinks}>
            <li>
              <a href={whatsappHref} className={styles.contactLink}>
                <ChatIcon className="size-5 shrink-0" aria-hidden="true" /> WhatsApp {BULK_WHATSAPP_NUMBER}
              </a>
            </li>
            <li>
              <a href={emailHref} className={styles.contactLink}>
                <MailIcon className="size-5 shrink-0" aria-hidden="true" /> {SUPPORT_EMAIL}
              </a>
            </li>
          </ul>
        </div>
        <div className={styles.checklist}>
          <h3>Include in your enquiry</h3>
          <ul>
            {ENQUIRY_DETAILS.map(({ label, hint }) => (
              <li key={label}>
                <CheckIcon className={styles.checkIcon} aria-hidden="true" />
                <div><strong>{label}</strong><p>{hint}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Container>
  );
}
