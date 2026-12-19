"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { ArrowRightIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui/button";

import styles from "./hero-carousel.module.css";

const ROTATION_DELAY_MS = 7000;

export type HeroSlide = {
  id: string;
  label: string;
  eyebrow: string;
  lines: string[];
  accent: string;
  description: string;
  additionalOffer?: { title: string; detail: string };
  primary: { label: string; href: string };
  secondary?: { label: string; href: string };
  image: { src: string; alt: string; width?: number; height?: number };
  mobile: {
    image: string;
    lines: string[];
    description: string;
    note: string;
    primaryLabel?: string;
    secondaryLabel?: string;
  };
  showSecondaryOnMobile?: boolean;
  posterWall?: {
    src: string;
    alt: string;
    crop?: { left: number; top: number; width: number; height: number; imageWidth: number; imageHeight: number };
  }[];
  note?: string;
};

function HeroScene({ slide, active }: { slide: HeroSlide; active: boolean }) {
  const common = {
    alt: slide.image.alt,
    sizes: "(min-width: 2400px) 2400px, 100vw",
    // These art-directed WebPs are already sized and compressed for the hero.
    // Serve them directly rather than enlarging them through the optimiser.
    unoptimized: true,
    loading: active ? "eager" as const : "lazy" as const,
    fetchPriority: active ? "high" as const : "low" as const,
  };
  const { props: desktop } = getImageProps({
    ...common,
    src: slide.image.src,
    width: slide.image.width ?? 1672,
    height: slide.image.height ?? 941,
  });
  const { props: mobile } = getImageProps({
    ...common,
    src: slide.mobile.image,
    width: 1024,
    height: 1536,
  });

  return (
    <picture>
      <source media="(max-width: 767px) and (max-aspect-ratio: 3/2)" srcSet={mobile.srcSet ?? mobile.src} sizes={mobile.sizes} width={1024} height={1536} />
      {/* The browser downloads only the matching phone or desktop composition. */}
      <img {...desktop} alt={slide.image.alt} className={styles.sceneImage} draggable={false} />
    </picture>
  );
}

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Slides whose pictures may be downloaded. Every slide is in the page, stacked
  // in one grid cell, so a lazy image in a hidden slide still counts as "in view"
  // and the browser fetched all of them at once, in front of the first slide's
  // own picture. Only the visible slide and the one after it are loaded.
  const [warm, setWarm] = useState<ReadonlySet<number>>(() => new Set([0]));
  const active = selected ?? 0;
  const slideCount = slides.length;
  const rootRef = useRef<HTMLElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressSwipeClick = useRef(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || slideCount < 2) return;

    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.intersectionRatio >= 0.25);
    }, { threshold: 0.25 });
    observer.observe(root);
    return () => observer.disconnect();
  }, [slideCount]);

  useEffect(() => {
    if (slideCount < 2) return;

    const wanted = [active, (active + 1) % slideCount];
    const warmUp = () =>
      setWarm((current) =>
        wanted.every((index) => current.has(index))
          ? current
          : new Set([...current, ...wanted]),
      );

    // After the shopper has moved on, the next slide is wanted now. On arrival
    // it waits until the page has loaded and the browser has nothing better to do.
    if (selected !== null) {
      warmUp();
      return;
    }

    let cancelled = false;
    let handle = 0;
    const whenIdle = () => {
      if (cancelled) return;
      if ("requestIdleCallback" in window) {
        handle = window.requestIdleCallback(warmUp, { timeout: 4000 });
      } else {
        handle = setTimeout(warmUp, 1500) as unknown as number;
      }
    };

    if (document.readyState === "complete") {
      whenIdle();
    } else {
      window.addEventListener("load", whenIdle, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", whenIdle);
      if ("cancelIdleCallback" in window) window.cancelIdleCallback(handle);
      else clearTimeout(handle);
    };
  }, [active, selected, slideCount]);

  useEffect(() => {
    if (slideCount < 2 || paused || hovered || !inView) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;

    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || motion.matches) return;

      timer = window.setTimeout(() => {
        const activeSlide = rootRef.current?.querySelector('[data-active="true"]');
        if (touchStart.current || activeSlide?.contains(document.activeElement)) {
          schedule();
          return;
        }
        setSelected((active + 1) % slideCount);
        setAnnouncement("");
      }, ROTATION_DELAY_MS);
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    motion.addEventListener("change", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      motion.removeEventListener("change", schedule);
    };
  }, [active, hovered, inView, paused, slideCount]);

  function select(index: number) {
    if (slideCount < 2) return;
    const next = (index + slideCount) % slideCount;
    if (next === active) return;

    // Keep keyboard focus usable when its current slide becomes inert.
    const root = rootRef.current;
    if (root?.querySelector('[data-active="true"]')?.contains(document.activeElement)) {
      root.focus({ preventScroll: true });
    }
    setSelected(next);
    setAnnouncement(`Slide ${next + 1} of ${slideCount}: ${slides[next].label}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      if ((event.target as Element).closest("input, textarea, select, [contenteditable]")) return;
      event.preventDefault();
      setPaused(true);
      select(active + (event.key === "ArrowRight" ? 1 : -1));
    }
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    suppressSwipeClick.current = false;
    if (event.pointerType === "mouse" || !event.isPrimary || (event.target as Element).closest("button")) return;
    touchStart.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.25) {
      event.preventDefault();
      suppressSwipeClick.current = true;
      select(active + (x < 0 ? 1 : -1));
    }
  }

  return (
    <section
      ref={rootRef}
      className={styles.hero}
      data-switched={selected !== null || undefined}
      aria-label="Litwalls highlights and offers"
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocusCapture={(event) => {
        if (event.target.matches(":focus-visible")) setPaused(true);
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setHovered(false);
      }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { touchStart.current = null; }}
      onClickCapture={(event) => {
        if (suppressSwipeClick.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressSwipeClick.current = false;
        }
      }}
    >
      <h1 className="sr-only">Wall posters online in India: posters that make your walls talk</h1>
      <div className={styles.slides}>
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            id={`hero-slide-${slide.id}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${slides.length}: ${slide.label}`}
            aria-hidden={active !== index}
            inert={active !== index}
            className={styles.slide}
            data-active={active === index}
          >
            <div className={styles.productVisual}>
              {active === index || warm.has(index) ? <HeroScene slide={slide} active={active === index} /> : null}
              {slide.posterWall ? (
                <div className={styles.posterWall} role="group" aria-label="Posters featured in this bundle">
                  {slide.posterWall.map((poster) => (
                    <div
                      key={poster.src}
                      className={styles.posterPrint}
                      style={poster.crop ? { aspectRatio: `${poster.crop.width} / ${poster.crop.height}` } : undefined}
                    >
                      {active === index || warm.has(index) ? <Image
                        src={poster.src}
                        alt={poster.alt}
                        width={1000}
                        height={poster.crop?.imageHeight ?? 1048}
                        sizes="(min-width: 2000px) 1100px, (min-width: 1280px) 900px, (min-width: 768px) 650px, 450px"
                        loading={active === index ? "eager" : "lazy"}
                        unoptimized
                        className={styles.cataloguePoster}
                        style={poster.crop ? {
                          width: `${poster.crop.imageWidth / poster.crop.width * 100}%`,
                          height: `${poster.crop.imageHeight / poster.crop.height * 100}%`,
                          left: `${-poster.crop.left / poster.crop.width * 100}%`,
                          top: `${-poster.crop.top / poster.crop.height * 100}%`,
                        } : undefined}
                        draggable={false}
                      /> : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <div className={styles.body}>
              <div className={styles.copy}>
                <p className={styles.eyebrow}><span aria-hidden="true" />{slide.eyebrow}</p>
                <h2 className={styles.title}>
                  <span className={styles.desktopCopy}>
                    {slide.lines.map((line) => <span key={line}>{line}</span>)}
                  </span>
                  <span className={styles.mobileCopy}>
                    {slide.mobile.lines.map((line) => <span key={line}>{line}</span>)}
                  </span>
                  <em>{slide.accent}</em>
                </h2>
                <p className={styles.description}>
                  <span className={styles.desktopCopy}>{slide.description}</span>
                  <span className={styles.mobileCopy}>{slide.mobile.description}</span>
                </p>
                <div className={styles.actions} data-mobile-secondary={slide.showSecondaryOnMobile || undefined}>
                  <ButtonLink href={slide.primary.href} size="lg" className={styles.shopButton}>
                    <span className={styles.desktopCopy}>{slide.primary.label}</span>
                    <span className={styles.mobileCopy}>{slide.mobile.primaryLabel ?? slide.primary.label}</span>
                    <ArrowRightIcon aria-hidden="true" className="size-4" />
                  </ButtonLink>
                  {slide.secondary ? (
                    <Link href={slide.secondary.href} className={styles.secondaryLink}>
                      <span className={styles.desktopCopy}>{slide.secondary.label}</span>
                      <span className={styles.mobileCopy}>{slide.mobile.secondaryLabel ?? slide.secondary.label}</span>
                      <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                    </Link>
                  ) : null}
                </div>
                {slide.additionalOffer ? (
                  <Link href="/#offers" className={styles.additionalOffer}>
                    <span>
                      <strong>{slide.additionalOffer.title}</strong>
                      <span>{slide.additionalOffer.detail}</span>
                    </span>
                    <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  </Link>
                ) : null}
                <p className={styles.note}>
                  <span className={styles.desktopCopy}>{slide.note}</span>
                  <span className={styles.mobileCopy}>{slide.mobile.note}</span>
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.arrow} aria-label="Previous slide" onClick={() => select(active - 1)}>
          <ArrowRightIcon aria-hidden="true" className="size-5 rotate-180" />
        </button>
        <button type="button" className={styles.arrow} aria-label="Next slide" onClick={() => select(active + 1)}>
          <ArrowRightIcon aria-hidden="true" className="size-5" />
        </button>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
