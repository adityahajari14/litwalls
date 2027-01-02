"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import {
  ArrowRightIcon,
  BagIcon,
  ChevronDownIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  UserIcon,
} from "@/components/icons";
import { CartBadge } from "@/components/cart/cart-badge";
import { CollectionCard } from "@/components/collection-card";
import { useCart } from "@/components/cart/cart-provider";
import { SearchDialog } from "@/components/search/search-dialog";
import { Overlay } from "@/components/ui/overlay";
import { SPLIT_HREF } from "@/lib/links";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/offers";
import { MAIN_NAV } from "@/lib/navigation";
import { cn } from "@/lib/cn";
import { orderCollectionCards } from "@/lib/collection-covers";
import type { CollectionSummary } from "@/lib/shopify/types";
import styles from "./header-collections.module.css";

const ICON_BUTTON =
  "grid size-10 place-items-center rounded-full text-ink-700 transition duration-200 hover:bg-ink-100 hover:text-ink-950 active:scale-95";

/**
 * Which MAIN_NAV items get a collections submenu. Matched by href rather than
 * a boolean on the nav item itself, so the submenu logic lives entirely here
 * instead of leaking a header-specific concern into the shared nav config.
 */
const COLLECTIONS_HREF = "/collections";


type Submenu = {
  panelId: string;
  /** Names the panel, and the mobile show/hide button. */
  label: string;
  cards: CollectionSummary[];
  /** Where a card goes, when not to the collection's own page. */
  cardHref?: (collection: CollectionSummary) => string;
  browse: { href: string; label: string };
};

/**
 * Pointer has to rest on the trigger this long before the panel opens, so
 * sweeping across the nav on the way to the cart doesn't flash it.
 */
const OPEN_DELAY_MS = 70;

/**
 * And has to be gone this long before it closes — long enough to cross the gap
 * between trigger and panel, or to recover from overshooting an edge.
 */
const CLOSE_DELAY_MS = 180;

/**
 * Reports whether the catalogue is showing split posters, so the right nav
 * item is underlined. Its own component because useSearchParams needs a
 * Suspense boundary, and the header itself must still be prerendered.
 */
function SplitViewWatcher({ onChange }: { onChange: (split: boolean) => void }) {
  const pathname = usePathname();
  const split =
    useSearchParams().get("format") === "split" && pathname === "/products";

  useEffect(() => onChange(split), [split, onChange]);
  return null;
}

/** True when `href` is the page being viewed, or a parent of it. */
function isCurrent(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header({
  collections,
  splitCounts,
}: {
  collections: CollectionSummary[];
  /** Ready-made split sets per collection handle. */
  splitCounts: Record<string, number>;
}) {
  const pathname = usePathname();
  const [splitView, setSplitView] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Both hold the nav item's href, so only one submenu is ever open.
  const [mobileSubmenu, setMobileSubmenu] = useState<string | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const { cart, cartButton, open: openCart } = useCart();
  const cartCount = cart?.totalQuantity ?? 0;

  // Closes the whole drawer, not just its top level — reopening it later
  // should start collapsed rather than wherever a submenu toggle was left.
  function closeMenu() {
    setMenuOpen(false);
    setMobileSubmenu(null);
  }

  /**
   * Driven in JS rather than pure CSS group-hover: the trigger link and the
   * dropdown panel are visually separated (the panel sits below with a gap
   * for breathing room), and relying on the pointer staying over a continuous
   * hoverable box across that gap was flaky in practice — a small lateral
   * move while crossing it, or ordinary pointer jitter, closed the menu
   * before the cursor reached it. A short close delay tolerates that: the
   * timer is cancelled the instant the pointer lands on either the trigger or
   * the panel, and only actually closes once it's left both for good.
   *
   * One timer for both directions, so a pending open and a pending close can
   * never both be live and fire out of order.
   */
  const menuTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setSubmenu(href: string | null, delay: number) {
    if (menuTimer.current) clearTimeout(menuTimer.current);
    menuTimer.current =
      delay > 0 ? setTimeout(() => setOpenSubmenu(href), delay) : null;
    if (delay === 0) setOpenSubmenu(href);
  }

  useEffect(() => {
    return () => {
      if (menuTimer.current) clearTimeout(menuTimer.current);
    };
  }, []);

  // Arriving on a new page closes whatever was open. Without this the
  // collections panel stayed up after its own links were clicked — the pointer
  // was still over it, so nothing ever told it to close — and covered the top
  // of the page it had just navigated to.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpenSubmenu(null);
    setMenuOpen(false);
    setMobileSubmenu(null);
  }

  // ⌘K / Ctrl-K opens search from anywhere; "/" does too, but only when the
  // shopper isn't already typing into a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Autofill and some in-app browsers send key events with no key.
      const key = event.key?.toLowerCase();
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const orderedCollections = orderCollectionCards(collections);
  const submenus: Record<string, Submenu> = {
    [COLLECTIONS_HREF]: {
      panelId: "header-collections-panel",
      label: "collections",
      cards: orderedCollections,
      browse: { href: COLLECTIONS_HREF, label: "Browse all collections" },
    },
    [SPLIT_HREF]: {
      panelId: "header-split-panel",
      label: "split poster collections",
      // Only collections that have split sets, counted in split sets.
      cards: orderedCollections
        .filter(
          (collection) =>
            collection.handle !== "custom-prints" && splitCounts[collection.handle],
        )
        .map((collection) => ({
          ...collection,
          productCount: splitCounts[collection.handle],
        })),
      cardHref: (collection) => `${SPLIT_HREF}&collection=${collection.handle}`,
      browse: { href: SPLIT_HREF, label: "Browse all split posters" },
    },
  };

  /** Which nav item is the page being viewed. */
  function isActive(href: string) {
    if (href === SPLIT_HREF) return splitView;
    // A page with its own nav item doesn't also light up its parent's.
    const ownItem = MAIN_NAV.some(
      (item) => item.href !== href && item.href === pathname,
    );
    return (
      isCurrent(pathname, href) &&
      !ownItem &&
      !(splitView && href === "/products")
    );
  }

  return (
    <header className="sticky top-0 z-50 border-b border-ink-100 bg-paper/85 backdrop-blur-md">
      <Suspense fallback={null}>
        <SplitViewWatcher onChange={setSplitView} />
      </Suspense>
      <div className="mx-auto flex h-16 max-w-8xl items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:grid lg:h-20 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-3 xl:gap-8 xl:px-8 2xl:px-12 3xl:max-w-9xl 3xl:px-16">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className={cn(ICON_BUTTON, "-ml-2 lg:hidden")}
          aria-label="Open menu"
          aria-expanded={menuOpen}
        >
          <MenuIcon className="size-5" />
        </button>

        <Link href="/" className="shrink-0 lg:justify-self-start" aria-label="Litwalls home">
          {/* Animated, so `unoptimized` is mandatory — next/image would strip
              the animation. That makes the file we commit the file every
              visitor downloads, which is why it is pre-sized to the 240px it
              is actually drawn at rather than the 1123px master (see
              scripts/optimize-logo.js; the master lives in assets/).

              `loading="eager"` rather than `preload`: this is above the fold
              and must not lazy-load, but it is never the LCP element.
              `fetchPriority="low"` because React still adds a preload for any
              eager image in the page shell, and at the default priority that
              ~300KB file fought the hero for the first bytes on every page;
              as low priority it still loads, just after the hero. */}
          <Image
            src="/brand/logo-animated.webp"
            alt="Litwalls"
            width={240}
            height={83}
            unoptimized
            loading="eager"
            fetchPriority="low"
            className="h-8 w-auto lg:h-10"
          />
        </Link>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-2.5 xl:gap-5 2xl:gap-8">
            {MAIN_NAV.map((item) => {
              const submenu = submenus[item.href];
              const current = isActive(item.href);
              const expanded = openSubmenu === item.href;

              const linkClass = cn(
                "relative inline-flex items-center gap-1 py-2 text-[13px] whitespace-nowrap transition-colors hover:text-ink-950 xl:text-[15px]",
                "after:absolute after:bottom-0 after:left-0 after:h-0.5 after:bg-brand-500 after:transition-[width] after:duration-300 after:ease-out-soft hover:after:w-full",
                current ? "text-ink-950 after:w-full" : "text-ink-700 after:w-0",
              );

              if (!submenu || submenu.cards.length === 0) {
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={current ? "page" : undefined}
                      className={linkClass}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              }

              return (
                <li
                  key={item.href}
                  onMouseEnter={() => setSubmenu(item.href, OPEN_DELAY_MS)}
                  onMouseLeave={() => setSubmenu(null, CLOSE_DELAY_MS)}
                  // On the <li>, not the link: focus events bubble, so tabbing
                  // from the trigger into the panel is a blur immediately
                  // followed by a focus, and the close never fires. Bound to
                  // the link alone, the panel shut the moment a keyboard user
                  // stepped into it.
                  onFocus={() => setSubmenu(item.href, 0)}
                  onBlur={() => setSubmenu(null, CLOSE_DELAY_MS)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.currentTarget.querySelector<HTMLAnchorElement>(`a[aria-controls="${submenu.panelId}"]`)?.focus();
                      setSubmenu(null, 0);
                    }
                  }}
                >
                  <Link
                    href={item.href}
                    aria-haspopup="true"
                    aria-expanded={expanded}
                    aria-controls={submenu.panelId}
                    aria-current={current ? "page" : undefined}
                    // The click is a navigation; the panel has done its job
                    // at that point and should get out of the way
                    // rather than hang over the page that is loading.
                    onClick={() => setSubmenu(null, 0)}
                    className={cn(
                      linkClass,
                      expanded && "text-ink-950 after:w-full",
                    )}
                  >
                    {item.label}
                    <ChevronDownIcon
                      className={cn(
                        "size-3.5 text-ink-400 transition-transform duration-300 ease-out-soft",
                        expanded && "rotate-180",
                      )}
                    />
                  </Link>

                  {/* The same collection artwork as the homepage, in compact
                      cards. Position against the header so the panel stays
                      inside narrower desktop viewports. */}
                  <div
                    className={cn(
                      // Top padding bridges the header-to-panel gap without
                      // making the pointer leave the hoverable box.
                      styles.position,
                      // Settles downward out of the trigger, the same
                      // direction the search dialog arrives from, so the
                      // panel reads as belonging to the link above it rather
                      // than appearing over it. `visibility` is transitioned
                      // too, so the closed panel is neither focusable nor
                      // clickable but still gets to fade out first.
                      "origin-top transition-[opacity,visibility,translate,scale] ease-out-soft",
                      expanded
                        ? "visible translate-y-0 scale-100 opacity-100 duration-300"
                        : "pointer-events-none invisible -translate-y-2 scale-[0.98] opacity-0 duration-200",
                    )}
                  >
                    <div id={submenu.panelId} role="region" aria-label={`Menu of ${submenu.label}`} aria-hidden={!expanded} inert={!expanded} className={styles.panel}>
                      <ul
                        className={styles.grid}
                        // Sized to the collections there are, so three of
                        // them make a three-wide panel rather than a
                        // four-wide one with a hole in it.
                        style={{
                          gridTemplateColumns: `repeat(${Math.min(submenu.cards.length, 4)}, minmax(0, 1fr))`,
                        }}
                      >
                        {submenu.cards.map((collection) => (
                          <li key={collection.id}>
                            <CollectionCard collection={collection} compact href={submenu.cardHref?.(collection)} onNavigate={() => setSubmenu(null, 0)} />
                          </li>
                        ))}
                      </ul>

                      <Link
                        href={submenu.browse.href}
                        onClick={() => setSubmenu(null, 0)}
                        className={styles.browse}
                      >
                        {submenu.browse.label}
                        <ArrowRightIcon className="size-3.5" />
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1 lg:ml-0 lg:justify-self-end">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className={ICON_BUTTON}
            aria-label="Search"
            aria-expanded={searchOpen}
          >
            <SearchIcon className="size-5" />
          </button>
          <Link
            href="/account"
            className={cn(ICON_BUTTON, "hidden sm:grid")}
            aria-label="Account"
          >
            <UserIcon className="size-5" />
          </Link>
          <button
            ref={cartButton}
            type="button"
            onClick={openCart}
            className={cn(ICON_BUTTON, "relative -mr-2")}
            aria-label={`Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
          >
            <BagIcon className="size-5" />
            <CartBadge count={cartCount} />
          </button>
        </div>
      </div>

      {/* Portalled into <body> by Overlay. Rendered here it sat inside this
          header's `backdrop-blur`, which makes the header the containing
          block for `position: fixed` — so the "full-screen" drawer was laid
          out against a 64px-high strip and its nav collapsed to nothing. */}
      <Overlay
        open={menuOpen}
        onClose={closeMenu}
        label="Menu"
        side="left"
        className="z-60 lg:hidden"
        panelClassName="w-[min(22rem,88vw)] bg-paper shadow-lift"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-ink-100 px-4">
          <Link href="/" onClick={closeMenu} aria-label="Litwalls home">
            <Image
              src="/brand/logo-animated.webp"
              alt="Litwalls"
              width={240}
              height={83}
              unoptimized
              fetchPriority="low"
              className="h-8 w-auto"
            />
          </Link>
          <button
            type="button"
            onClick={closeMenu}
            className={ICON_BUTTON}
            aria-label="Close menu"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>

        <nav
          aria-label="Mobile"
          className="flex-1 overflow-y-auto overscroll-contain px-3 py-4"
        >
          {/* Looks like the search field it opens. Search is the fastest way
              through a catalogue on a phone, and from inside the menu it was
              two taps and a close away. */}
          <button
            type="button"
            onClick={() => {
              closeMenu();
              setSearchOpen(true);
            }}
            className="mb-3 flex h-11 w-full items-center gap-3 rounded-full border border-ink-200 bg-white px-4 text-left text-sm text-ink-400 transition-colors hover:border-ink-300"
          >
            <SearchIcon className="size-4 shrink-0" />
            Search posters
          </button>

          <ul className="stagger-in">
            {MAIN_NAV.map((item, index) => {
              const submenu = submenus[item.href];
              const current = isActive(item.href);
              const expanded = mobileSubmenu === item.href;
              const stagger = { "--i": index } as React.CSSProperties;

              const rowClass = cn(
                "block rounded-card px-4 py-3.5 text-[17px] font-medium transition-colors",
                current ? "text-brand-600" : "text-ink-900",
              );

              if (!submenu || submenu.cards.length === 0) {
                return (
                  <li key={item.href} style={stagger}>
                    <Link
                      href={item.href}
                      onClick={closeMenu}
                      aria-current={current ? "page" : undefined}
                      className={cn(rowClass, "active:bg-ink-100")}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              }

              // No hover on touch, so a submenu gets a tap-to-expand
              // disclosure here instead of the desktop hover panel.
              return (
                <li key={item.href} style={stagger}>
                  <div className="flex items-center rounded-card">
                    <Link
                      href={item.href}
                      onClick={closeMenu}
                      aria-current={current ? "page" : undefined}
                      className={cn(rowClass, "flex-1 active:bg-ink-100")}
                    >
                      {item.label}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setMobileSubmenu(expanded ? null : item.href)}
                      aria-expanded={expanded}
                      aria-controls={`mobile-${submenu.panelId}`}
                      aria-label={`${expanded ? "Hide" : "Show"} ${submenu.label}`}
                      className="grid size-12 shrink-0 place-items-center rounded-full text-ink-500 transition-colors active:bg-ink-100"
                    >
                      <ChevronDownIcon
                        className={cn(
                          "size-4 transition-transform duration-300 ease-out-soft",
                          expanded && "rotate-180",
                        )}
                      />
                    </button>
                  </div>

                  {/* Grid rows 0fr → 1fr is the one way to animate to a
                      height the browser has to measure that works everywhere.
                      The list stays in the DOM, so `inert` is what keeps its
                      links out of the tab order while it is collapsed. */}
                  <div
                    id={`mobile-${submenu.panelId}`}
                    inert={!expanded}
                    className={cn(
                      "grid transition-[grid-template-rows,opacity] duration-300 ease-out-soft",
                      expanded
                        ? "grid-rows-[1fr] opacity-100"
                        : "grid-rows-[0fr] opacity-0",
                    )}
                  >
                    <ul className={styles.mobileGrid}>
                      {submenu.cards.map((collection) => (
                        <li key={collection.id}>
                          <CollectionCard collection={collection} compact href={submenu.cardHref?.(collection)} onNavigate={closeMenu} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              );
            })}
            <li style={{ "--i": MAIN_NAV.length } as React.CSSProperties}>
              <Link
                href="/account"
                onClick={closeMenu}
                className="flex items-center gap-2.5 rounded-card px-4 py-3.5 text-[17px] font-medium text-ink-900 transition-colors active:bg-ink-100"
              >
                <UserIcon className="size-5 text-ink-500" />
                Account
              </Link>
            </li>
          </ul>
        </nav>

        <p className="shrink-0 border-t border-ink-100 px-6 py-4 text-sm text-ink-500">
          Free shipping over ₹{FREE_SHIPPING_THRESHOLD}
        </p>
      </Overlay>

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        collections={collections}
      />
    </header>
  );
}
