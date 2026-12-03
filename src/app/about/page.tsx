import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { ArrowRightIcon, ChatIcon, TruckIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { DAMAGE_PROOF, DISPATCH_DAYS, REPLACEMENT_WINDOW_DAYS, SUPPORT_EMAIL } from "@/lib/company";
import { absoluteUrl } from "@/lib/site";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "The story behind Litwalls, an independent poster shop. Explore our poster collections, custom photo prints, and how we print each order.",
  alternates: { canonical: absoluteUrl("/about") },
};

export default function AboutPage() {
  return (
    <article className={styles.page}>
      <header className={styles.hero}>
        <picture className={styles.heroImage}>
          <source media="(max-width: 767px)" srcSet="/brand/about-poster-wall-mobile.webp" />
          <Image
            src="/brand/about-poster-wall.webp"
            alt="The Truman Show, Porsche, and The Weeknd posters on a wall above a walnut console"
            fill
            loading="eager"
            fetchPriority="high"
            unoptimized
          />
        </picture>
        <Container className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>About Litwalls</p>
            <h1 className={styles.heroTitle}>
              Make room for <span>what you love.</span>
            </h1>
            <p className={styles.heroIntro}>
              We print posters and photo prints for the things you want around
              you, from favourite films and artists to photos of your own.
            </p>
            <div className={styles.heroActions}>
              <ButtonLink href="#story" className={styles.storyButton}>
                Read our story <ArrowRightIcon className="size-4 rotate-90" aria-hidden="true" />
              </ButtonLink>
              <Link href="/products" className={styles.heroLink}>Browse posters</Link>
            </div>
          </div>
        </Container>
      </header>

      <Container>
        <section id="story" className={styles.story} aria-labelledby="story-title">
          <div className={`reveal ${styles.storyCopy}`}>
            <p className={styles.eyebrow}>Why we started</p>
            <h2 id="story-title" className={styles.sectionTitle}>A better everyday poster.</h2>
            <p>
              We started Litwalls because the posters we wanted often came on
              thin, glossy paper, and gallery prints cost more than we wanted
              to spend. We wanted a sturdier print we could hang in a bedroom,
              above a desk, or in a first apartment.
            </p>
            <p>
              That&apos;s why we use heavier paper with a matte finish. The print
              feels substantial in your hands and catches less glare from a
              window or desk lamp.
            </p>
            <dl className={styles.paperDetails}>
              <div><dt>Paper weight</dt><dd>300 gsm</dd></div>
              <div><dt>Finish</dt><dd>Matte</dd></div>
            </dl>
          </div>
          <picture className={`reveal ${styles.storyImage}`}>
            <source media="(max-width: 639px)" srcSet="/brand/about-print-studio-mobile.webp" />
            <Image
              src="/brand/about-print-studio.webp"
              alt="Overlapping matte Ferrari and Totoro prints on a wooden table"
              fill
              unoptimized
            />
          </picture>
        </section>
      </Container>

      <section className={styles.ranges} aria-labelledby="ranges-title">
        <Container>
          <h2 id="ranges-title" className={`reveal ${styles.sectionTitle}`}>Find your kind of print.</h2>
          <div className={`reveal-stagger ${styles.rangeGrid}`}>
            <div className={styles.rangeCard}>
              <div className={styles.rangeImage}>
                <Image src="/brand/hero-split-posters-mobile.webp" alt="A blue McLaren poster spanning three wall panels" fill unoptimized />
              </div>
              <div className={styles.rangeCopy}>
                <h3>Shop the collections</h3>
                <p>
                  Explore designs from film, music, anime, motorsport, and more.
                  Choose a single poster or a split set that carries one image
                  across three panels.
                </p>
                <Link href="/collections" className={styles.rangeLink}>
                  Browse collections <ArrowRightIcon className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className={styles.rangeCard}>
              <div className={styles.rangeImage} data-crop="photos">
                <Image src="/brand/hero-photo-prints-mobile.webp" alt="Retro and pocket photo prints arranged on a desk" fill unoptimized />
              </div>
              <div className={styles.rangeCopy}>
                <h3>Print your own</h3>
                <p>
                  Upload a photo or a design and pick a size. We make custom
                  posters and split sets, as well as retro prints and mini
                  pocket prints for your photos.
                </p>
                <Link href="/custom" className={styles.rangeLink}>
                  Explore custom prints <ArrowRightIcon className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <Container className={styles.orderSection}>
        <section className={styles.orderPanel} aria-labelledby="order-title">
          <h2 id="order-title" className={`reveal ${styles.sectionTitle}`}>After you order.</h2>
          <div className={`reveal-stagger ${styles.orderGrid}`}>
            <div className={styles.orderItem}>
              <TruckIcon className={styles.orderIcon} aria-hidden="true" />
              <div>
                <h3>Printing and delivery</h3>
                <p>
                  We print to order and dispatch within {DISPATCH_DAYS} days.
                  We&apos;ll send you a tracking link when your order ships.
                </p>
                <Link href="/shipping" className={styles.orderLink}>Shipping details</Link>
              </div>
            </div>
            <div className={styles.orderItem}>
              <ChatIcon className={styles.orderIcon} aria-hidden="true" />
              <div>
                <h3>Help with a print or order</h3>
                <p>
                  Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> with
                  your question or order number. If a print arrives damaged, send
                  us {DAMAGE_PROOF} within {REPLACEMENT_WINDOW_DAYS} days of delivery
                  and we&apos;ll send a replacement free of charge.
                </p>
                <Link href="/returns" className={styles.orderLink}>Returns policy</Link>
              </div>
            </div>
          </div>
        </section>
      </Container>
    </article>
  );
}
