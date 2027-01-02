"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  ArrowRightIcon,
  BagIcon,
  CashIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  GiftIcon,
  ImageIcon,
  LockIcon,
  TagIcon,
  TruckIcon,
} from "@/components/icons";
import { useCart } from "@/components/cart/cart-provider";
import { FreeShippingBar } from "@/components/cart/free-shipping-bar";
import { GiftCard } from "@/components/cart/gift-card";
import { GiftPhotos } from "@/components/cart/gift-photos";
import { LineArtwork, lineArtwork } from "@/components/cart/line-artwork";
import { artworkThumbnail } from "@/lib/artwork-thumbnail";
import { useGiftOptionIds } from "@/components/cart/use-gift-options";
import { ButtonLink } from "@/components/ui/button";
import { Overlay } from "@/components/ui/overlay";
import { setCheckoutOpening } from "@/lib/checkout/opening";
import { prepareCheckout } from "@/lib/checkout/prepare-checkout";
import { startCheckout } from "@/lib/checkout/start-checkout";
import { trackGaCartLineChange, trackGaViewCart } from "@/lib/analytics/google-analytics";
import { trackMetaCartLineAdd } from "@/lib/analytics/meta-pixel";
import { trackCartLinesAdd } from "@/lib/analytics/shopify";
import { cn } from "@/lib/cn";
import { REPLACEMENT_WINDOW_DAYS } from "@/lib/company";
import { PincodeCheck } from "@/components/product/pincode-check";
import { usePincodeDelivery, useUndeliverable } from "@/lib/delivery-pincode";
import { deliveryEstimate, deliveryFee } from "@/lib/marketing";
import { otherOptionsLabel, sizeChoices } from "@/lib/cart-sizes";
import { CUSTOM_ART_ATTRIBUTE, CUSTOM_CROP_ATTRIBUTE } from "@/lib/custom-poster";
import { formatMoney } from "@/lib/money";
import {
  BORDER_ATTRIBUTE,
  hasBorderChoice,
  isBorderless,
  NO_BORDER,
  WHITE_BORDER,
} from "@/lib/poster-border";
import {
  appliedBundles,
  BUNDLE_LIMIT,
  bundleForQuantity,
  bundleFreeCount,
  bundleQuantities,
  COD_FEE,
  FLAT_SHIPPING_FEE,
  PREPAID_DISCOUNT_PERCENT,
  GIFT_PHOTOS,
  giftNeedsPhotos,
  giftOptionForLine,
  giftPhotos,
  isGiftLine,
  lineDisplayTotal,
  nextBundle,
  GIFT_DISCOUNT_ALIAS,
  SINGLE_BUNDLES,
  SPLIT_BUNDLES,
  type Bundle,
} from "@/lib/offers";
import {
  changeLineBorder,
  changeLineSize,
  removeItem,
  updateItemQuantity,
} from "@/lib/cart-changes";
import type { CartActionResult } from "@/lib/shopify/actions";
import {
  cartDiscountBreakdown,
  cartDiscountTotal,
  cartUndiscountedTotal,
  type Cart,
  type CartLine,
} from "@/lib/shopify/types";
import styles from "./cart-drawer.module.css";

/** "Buy 4, get 3 free" — the same words the offer is advertised with. */
function bundleLabel(bundle: Bundle) {
  return `Buy ${bundle.pay}, get ${bundleFreeCount(bundle)} free`;
}

/** A row of the discount breakdown, in words rather than codes the site applies by itself. */
function discountName(name: string) {
  if (name === GIFT_DISCOUNT_ALIAS) return "Free gift";
  const bundle = [...SINGLE_BUNDLES, ...SPLIT_BUNDLES].find((entry) => entry.code === name);
  if (bundle) return `Bundle savings (${bundleLabel(bundle).toLowerCase()})`;
  return name || "Other discounts";
}

/**
 * "Add 3 more posters and get 3 free."
 *
 * Shown only while there is a rung left to reach. This is the one piece of
 * nudging in the cart that earns its place: it names an exact, small action
 * and what it is worth, rather than a generic "spend more to save".
 *
 * The distance is measured to the rung's full set, free posters included.
 * Shopify only applies a buy-X-get-Y once every one of those is in the cart —
 * it never adds the free ones itself — so "buy 4, get 3 free" needs seven
 * posters in the basket. The earlier version counted to the paid four and
 * promised "3 come free" at a point where nothing happened; a customer who
 * followed it saw no discount and reasonably concluded the offer was broken.
 * When reaching the rung would not raise what the customer pays — four
 * posters in the cart, three more to add, still paying for four — the copy
 * says the rest are on us, because they are.
 *
 * Says nothing for a ladder whose rung the cart has already reached but which
 * Shopify did not apply (a poster outside the discount's collections, say).
 * Whatever went wrong there, promising the next rung on top of it would only
 * compound it.
 *
 * Counted by `bundleQuantities`, the same count the server uses to choose the
 * codes, so what is promised here is what gets applied. When an order can have
 * only one bundle (BUNDLE_LIMIT), it stays with the type that has it: reaching
 * a bundle of the other type would swap it, not add to it.
 *
 * Whichever ladder is closer to its next rung is the one worth naming; showing
 * both at once turns a single clear action into a decision.
 */
function BundleNudge({ cart }: { cart: Cart }) {
  const { singleQuantity, splitQuantity } = bundleQuantities(cart);

  const applied = appliedBundles(cart);

  const candidates = [
    { ladder: SINGLE_BUNDLES, have: singleQuantity, unit: "poster" },
    { ladder: SPLIT_BUNDLES, have: splitQuantity, unit: "split set" },
  ]
    .map((entry) => ({
      ...entry,
      bundle: nextBundle(entry.ladder, entry.have),
      // The rung this quantity should already be on, by our own count.
      reached: bundleForQuantity(entry.ladder, entry.have),
      // The rung Shopify has it on.
      applied: applied.find((bundle) => entry.ladder.includes(bundle)) ?? null,
    }))
    // Only ladders the cart has actually started: telling someone with four
    // posters that one split set earns two free is an upsell, not a nudge.
    .filter((entry) => entry.bundle !== null && entry.have > 0)
    // And only where Shopify agrees with that count so far.
    .filter((entry) => entry.reached === null || entry.applied !== null)
    .filter((entry) => BUNDLE_LIMIT === "per-type" || applied.length === 0 || entry.applied !== null)
    .map((entry) => ({ ...entry, needed: entry.bundle!.total - entry.have }))
    .sort((a, b) => a.needed - b.needed);

  const target = candidates[0];
  if (!target) return null;

  const bundle = target.bundle!;
  const free = bundleFreeCount(bundle);
  const units = `${target.unit}${target.needed === 1 ? "" : "s"}`;
  // What is being paid for now, against what the next rung charges for. If
  // the next rung charges for no more, everything still to add is free.
  const paidNow =
    target.have - (target.applied ? bundleFreeCount(target.applied) : 0);
  const restAreFree = bundle.pay <= paidNow;

  return (
    <section className={styles.rewardCard} aria-label="Bundle offer target">
      <div className={styles.rewardHeading}>
        <h3><TagIcon className="size-4" aria-hidden="true" /><span>{bundleLabel(bundle)}</span></h3>
        <span className={styles.rewardCount}>{target.have} / {bundle.total} {target.unit === "split set" ? "sets" : "posters"}</span>
      </div>
      <p className={styles.rewardDescription}>
        <strong>Add {target.needed} more {units}</strong>{restAreFree ? ", on us." : ` to unlock ${free} free.`}
      </p>
      <div role="progressbar" aria-label={`Progress toward ${target.unit} bundle`} aria-valuemin={0} aria-valuemax={bundle.total} aria-valuenow={Math.min(target.have, bundle.total)} aria-valuetext={`${target.have} of ${bundle.total} ${target.unit}s. Add ${target.needed} more; pay for ${bundle.pay} in total.`} className={styles.rewardTrack}>
        <span style={{ width: `${Math.min(100, Math.max(0, target.have / bundle.total * 100))}%` }} />
      </div>
    </section>
  );
}

/** A small menu on a cart line. The text shown is its own, over it the real select. */
function LineSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.sizeField}>
      <span>{label}</span>
      <span className={styles.sizeSelect}>
        <span aria-hidden="true">{options.find((option) => option.value === value)?.label}</span>
        <ChevronDownIcon className="size-3" aria-hidden="true" />
        <select
          aria-label={label}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

function LineItem({ line, amount, index, photosOpen = false, setPhotosOpen }: {
  line: CartLine;
  /** What the line costs, the gift's discount moved onto the gift (lineDisplayTotal). */
  amount: number;
  index: number;
  /** The gift line only: whether its photo panel is open. */
  photosOpen?: boolean;
  setPhotosOpen?: (open: boolean) => void;
}) {
  const { refresh } = useCart();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** A custom print's artwork, opened large below the line. */
  const [previewOpen, setPreviewOpen] = useState(false);
  /** `change`: units added (+) or taken away (−), reported once the cart accepts it. */
  const mutate = (run: () => Promise<CartActionResult>, change = 0) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await run();
        const counted = result.ok && change !== 0 && !isGiftLine(line);
        if (!result.ok) setError(result.message);
        else if (counted) {
          trackGaCartLineChange(line, change);
          if (change > 0) trackMetaCartLineAdd(line, change);
        }
        const cart = await refresh();
        // After the refresh, so Shopify's event carries the real cart id.
        if (counted && change > 0 && cart) trackCartLinesAdd(cart, [{ line, quantity: change }]);
      } catch {
        setError("We couldn't update this item. Please try again.");
      }
    });
  };

  const { product } = line.merchandise;
  const title = product.title.split("|")[0].trim();
  const isGift = isGiftLine(line);
  const isFree = amount === 0 && Number(line.cost.subtotalAmount.amount) > 0;
  const isBundleFree = !isGift && isFree;
  const giftOption = isGift ? giftOptionForLine(line) : null;
  const savedPhotos = isGift ? giftPhotos(line) : [];
  const photos = savedPhotos.length;
  // The customer's uploads: one per print in a photo set (Retro Prints, Mini
  // Pocket Prints), one design on a custom poster. They show in their own row;
  // the line's picture stays the product's image from Shopify, as for the gift.
  const art = lineArtwork(line);
  const setPhotos = art?.photos ?? [];
  // Sizes it can switch to in place, or null to show the variant as text.
  const sizes = sizeChoices(line);
  // "Artwork", "Artwork 2" … are file links, not something to read.
  const borderChoice = !isGift && hasBorderChoice(product);
  const isFileKey = (key: string) =>
    [CUSTOM_ART_ATTRIBUTE, CUSTOM_CROP_ATTRIBUTE].includes(key.replace(/ \d+$/, ""));
  const details = line.attributes.filter((attribute) =>
    !isFileKey(attribute.key) &&
    !attribute.key.startsWith("_") &&
    // Shown as its own menu, beside the size.
    !(borderChoice && attribute.key === BORDER_ATTRIBUTE),
  );
  const variant = line.merchandise.title !== "Default Title" ? line.merchandise.title : null;

  return (
    <li className={cn(styles.line, pending && styles.pending)} style={{ "--i": Math.min(index, 6) } as React.CSSProperties} aria-busy={pending}>
      <Link href={`/products/${product.handle}`} className={styles.thumbnail} aria-label={`View ${title}`}>
        {product.featuredImage ? (
          <Image src={product.featuredImage.url} alt={product.featuredImage.altText ?? product.title} fill sizes="80px" className="object-cover" />
        ) : <BagIcon className="size-6 text-ink-400" aria-hidden="true" />}
      </Link>
      <div className={styles.itemContent}>
        <div className={styles.itemHeading}>
          <Link href={`/products/${product.handle}`} className={styles.itemTitle}>{title}</Link>
          <button type="button" onClick={() => mutate(() => removeItem(line.id), -line.quantity)} disabled={pending} aria-label={`Remove ${product.title}`} className={styles.remove}><CloseIcon className="size-4" aria-hidden="true" /></button>
        </div>
        <div className={styles.lineOptions}>
          {sizes ? (
            <div className={styles.sizeRow}>
              <LineSelect
                label="Size"
                value={line.merchandise.id}
                options={sizes.map((choice) => ({
                  value: choice.variantId,
                  label: `${choice.size} · ${choice.unavailable ?? formatMoney(choice.price)}`,
                  disabled: choice.unavailable !== null,
                }))}
                disabled={pending}
                onChange={(next) => {
                  if (next !== line.merchandise.id) mutate(() => changeLineSize(line.id, next));
                }}
              />
              {otherOptionsLabel(line) ? <span className={styles.variant}>{otherOptionsLabel(line)}</span> : null}
            </div>
          ) : variant ? <p className={styles.variant}>{variant}</p> : null}
          {borderChoice ? (
            <div className={styles.sizeRow}>
              <LineSelect
                label="Border"
                value={isBorderless(line.attributes) ? NO_BORDER : WHITE_BORDER}
                options={[WHITE_BORDER, NO_BORDER].map((choice) => ({ value: choice, label: choice }))}
                disabled={pending}
                onChange={(next) => mutate(() => changeLineBorder(line.id, next === NO_BORDER))}
              />
            </div>
          ) : null}
        </div>
        {isGift || isBundleFree ? (
          <p className={styles.freeLabel}>{isGift ? <GiftIcon className="size-3.5" aria-hidden="true" /> : <TagIcon className="size-3.5" aria-hidden="true" />}{isGift ? "Your free gift" : "Free with your bundle"}</p>
        ) : line.quantity > 1 ? <p className={styles.unitPrice}>{formatMoney(line.merchandise.price)} each</p> : null}
        {details.length > 0 ? (
          <details className={styles.personalisation}>
            <summary>Personalisation details <ChevronDownIcon className="size-3" aria-hidden="true" /></summary>
            <ul data-clarity-mask="true">{details.map((attribute) => <li key={attribute.key}><span>{attribute.key}:</span> {attribute.value}</li>)}</ul>
          </details>
        ) : null}
        <div className={styles.itemBottom}>
          {isGift ? <span className={styles.variant}>Qty 1</span> : (
            <div className={styles.quantity} role="group" aria-label={`Quantity for ${product.title}`}>
              <button type="button" onClick={() => mutate(() => updateItemQuantity(line.id, line.quantity - 1), -1)} disabled={pending} aria-label="Decrease quantity">−</button>
              <span aria-live="polite" aria-atomic="true">{line.quantity}</span>
              <button type="button" onClick={() => mutate(() => updateItemQuantity(line.id, line.quantity + 1), 1)} disabled={pending} aria-label="Increase quantity">+</button>
            </div>
          )}
          <div className={styles.itemPrice}>
            {isFree ? <><span className={styles.originalPrice}>{formatMoney(line.cost.subtotalAmount)}</span><strong className={styles.free}>Free</strong></> : <strong>{formatMoney({ amount: String(amount), currencyCode: line.cost.totalAmount.currencyCode })}</strong>}
          </div>
        </div>
        {giftOption && !photosOpen ? (
          <div className={styles.giftLinePhotos}>
            {photos > 0 ? (
              // Tapping any of them reopens the set, ready to change.
              <button type="button" className={styles.giftLineThumbs} data-clarity-mask="true" disabled={pending} onClick={() => setPhotosOpen?.(true)} aria-label="Change your photos">
                {savedPhotos.map((photo) => (
                  // Already resized by Shopify's CDN.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={photo.url} src={artworkThumbnail(photo.url, 120)} alt="" />
                ))}
              </button>
            ) : null}
            <span>{photos >= GIFT_PHOTOS ? `${GIFT_PHOTOS} photos added` : photos > 0 ? `${photos} of ${GIFT_PHOTOS} photos added` : `Needs ${GIFT_PHOTOS} photos`}</span>
            <button type="button" className={photos >= GIFT_PHOTOS ? styles.offerApply : styles.giftSubmit} disabled={pending} onClick={() => setPhotosOpen?.(true)}>
              {photos >= GIFT_PHOTOS ? "Change photos" : "Add photos"}
            </button>
          </div>
        ) : null}
        {art && !previewOpen ? (
          <div className={styles.giftLinePhotos}>
            {/* Tapping the artwork opens it large. */}
            <button type="button" className={styles.giftLineThumbs} data-clarity-mask="true" onClick={() => setPreviewOpen(true)} aria-label={setPhotos.length > 1 ? "Preview your photos" : `Preview your ${art.noun}`}>
              {setPhotos.map((photo, photoIndex) => (
                // Already resized by Shopify's CDN.
                // eslint-disable-next-line @next/next/no-img-element
                <img key={photoIndex} src={artworkThumbnail(photo.url, 120)} alt="" style={art.format ? undefined : { aspectRatio: art.ratio, width: art.ratio > 1 ? 76 : 36 }} />
              ))}
            </button>
            <span>{setPhotos.length > 1 ? `${setPhotos.length} photos added` : "Your design"}</span>
            <span className={styles.artActions}>
              <button type="button" className={styles.artAction} onClick={() => setPreviewOpen(true)}>
                <ImageIcon className="size-3.5" aria-hidden="true" />Preview
              </button>
            </span>
          </div>
        ) : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </div>
      {giftOption && photosOpen ? <GiftPhotos option={giftOption} saved={savedPhotos} onClose={() => setPhotosOpen?.(false)} /> : null}
      {art && previewOpen ? <LineArtwork line={line} onClose={() => setPreviewOpen(false)} /> : null}
    </li>
  );
}

/**
 * Delivery on this cart, or null when it is not in rupees: the rate and the
 * free delivery threshold are rupee amounts. Shopify's cart total leaves it out.
 */
function cartDeliveryFee(cart: Cart) {
  const { amount, currencyCode } = cart.cost.subtotalAmount;
  return currencyCode === "INR" ? deliveryFee(Number(amount)) : null;
}

/**
 * How the total is made up. On a phone it scrolls with the items, because in
 * the bar at the bottom it covered them; elsewhere it stands above the total.
 */
function PriceDetails({ cart }: { cart: Cart }) {
  const currencyCode = cart.cost.totalAmount.currencyCode;
  const money = (amount: number) => formatMoney({ amount: String(amount), currencyCode });
  const delivery = cartDeliveryFee(cart);
  if (delivery === null && cartDiscountTotal(cart) <= 0) return null;
  return (
    <dl className={styles.breakdown}>
      <div><dt>Subtotal</dt><dd>{money(cartUndiscountedTotal(cart))}</dd></div>
      {cartDiscountBreakdown(cart).map((part) => (
        <div key={part.name} className={styles.savings}><dt>{discountName(part.name)}</dt><dd>−{money(part.amount)}</dd></div>
      ))}
      {delivery !== null ? <div><dt>Standard delivery</dt><dd>{delivery === 0 ? <><s className={styles.originalPrice}>{money(FLAT_SHIPPING_FEE)}</s> <span className={styles.free}>Free</span></> : money(delivery)}</dd></div> : null}
    </dl>
  );
}

/**
 * The two questions shoppers leave a full cart over, answered beside the
 * button: when it comes, and whether they can pay on delivery. The date is the
 * one the PIN code box above quotes.
 */
function CheckoutPromises() {
  const exact = usePincodeDelivery();
  const undeliverable = useUndeliverable();
  return (
    <ul className={styles.promises}>
      {undeliverable ? null : <li><TruckIcon className="size-4" aria-hidden="true" /><span>Arrives <strong>{exact?.range ?? deliveryEstimate().range}</strong></span></li>}
      <li><CashIcon className="size-4" aria-hidden="true" /><span>Cash on delivery available</span></li>
    </ul>
  );
}

export function CartDrawer() {
  const { cart, isOpen, close } = useCart();

  // GA4 view_cart, once each time the drawer opens. The cart is read through a
  // ref so that a cart update while it is open is not a second view.
  const latestCart = useRef(cart);
  useEffect(() => {
    latestCart.current = cart;
  }, [cart]);
  useEffect(() => {
    if (isOpen && latestCart.current) trackGaViewCart(latestCart.current);
  }, [isOpen]);

  return <Overlay open={isOpen} onClose={close} label="Shopping cart" side="right" className="z-60" panelClassName={styles.panel}><CartContents /></Overlay>;
}

function CartContents() {
  const { cart, close } = useCart();
  const [checkingOut, setCheckingOut] = useState(false);
  /** Razorpay's window is open over the cart. */
  const [paying, setPaying] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [askGift, setAskGift] = useState(false);
  const [giftPhotosOpen, setGiftPhotosOpen] = useState(false);
  const giftOptionIds = useGiftOptionIds();
  const lines = cart?.lines.nodes ?? [];
  // Shopify's confirmed figures, including order discounts, plus delivery.
  const discount = cart ? cartDiscountTotal(cart) : 0;
  const currency = cart?.cost.totalAmount.currencyCode ?? "INR";
  const isEmpty = lines.length === 0;
  // In the cart but not yet printable: worth one question before checkout.
  const unprintedGift = giftNeedsPhotos(cart);
  const { refresh } = useCart();

  // Someone who stays on a cart is likely to check out, so Razorpay is told
  // about it while they read. Any change to the cart starts the wait again.
  const canPrepare = !unprintedGift && !checkingOut && !paying;
  useEffect(() => {
    if (!cart || !canPrepare) return;
    const timer = setTimeout(() => prepareCheckout(cart), 1000);
    return () => clearTimeout(timer);
  }, [cart, canPrepare]);

  /** `without`: the free gift, when the shopper goes on without its photos. */
  async function checkout(without?: CartLine) {
    if (!cart?.checkoutUrl || checkingOut) return;
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      let target = cart;
      if (without) {
        setCheckoutOpening(true);
        const removed = await removeItem(without.id);
        const next = removed.ok ? await refresh() : null;
        if (!next?.checkoutUrl) throw new Error("The gift could not be taken out");
        target = next;
      }
      setPaying(true);
      const outcome = await startCheckout(target, { onClose: () => setPaying(false) });
      if (outcome.via !== "shopify") setCheckingOut(false);
    } catch {
      setCheckoutOpening(false);
      setPaying(false);
      setCheckingOut(false);
      setCheckoutError("We couldn't open checkout. Please try again.");
    }
  }
  const bundles = cart ? appliedBundles(cart) : [];
  const delivery = cart ? cartDeliveryFee(cart) : null;
  const money = (amount: number) => formatMoney({ amount: String(amount), currencyCode: currency });
  const totalNote = <p className={styles.totalNote}>{delivery === null ? "Delivery calculated at checkout. " : null}Save {PREPAID_DISCOUNT_PERCENT}% when you pay online. Cash on delivery adds ₹{COD_FEE}.</p>;
  // Under the total on a phone, where the price details are further up the page.
  const totalCaption = delivery ? `Includes ${money(delivery)} delivery` : discount > 0 ? `You save ${money(discount)}` : delivery === 0 ? "Includes free delivery" : null;
  const reassurance = <p className={styles.reassurance}>Secure checkout <span aria-hidden="true">·</span> {REPLACEMENT_WINDOW_DAYS}-day replacement</p>;

  return <>
    <header className={styles.header}>
      <div className={styles.heading}><h2>Your cart</h2>{!isEmpty ? <span className={styles.count}>{cart?.totalQuantity} {cart?.totalQuantity === 1 ? "item" : "items"}</span> : null}</div>
      <button type="button" onClick={close} aria-label="Close cart" className={styles.close}><CloseIcon className="size-5" aria-hidden="true" /></button>
    </header>
    {isEmpty ? <div className={styles.empty}>
      <span className={styles.emptyIcon}><BagIcon className="size-8" aria-hidden="true" /></span>
      <h3>Your walls are waiting.</h3>
      <p>Your cart is empty. Find a print you love and make it yours.</p>
      <ButtonLink href="/products" onClick={close} className={styles.emptyButton}>Explore posters <ArrowRightIcon className="size-4" aria-hidden="true" /></ButtonLink>
    </div> : <>
      <div className={styles.body}>
        {cart ? <div className={styles.rewardTargets}><div className={styles.rewardGroup}>
          <FreeShippingBar subtotal={cart.cost.subtotalAmount} />
          {bundles.map((bundle) => <p key={bundle.code} className={styles.appliedBundle}><CheckIcon className="size-4" aria-hidden="true" />{bundleLabel(bundle)}{bundles.length > 1 ? (SPLIT_BUNDLES.includes(bundle) ? " on split sets," : " on posters,") : ""} applied automatically.</p>)}
          <BundleNudge cart={cart} />
          <GiftCard cart={cart} optionIds={giftOptionIds} />
        </div></div> : null}
        <ul className={`${styles.items} stagger-in`} aria-label="Cart items">{lines.map((line, index) => <LineItem key={line.id} line={line} amount={cart ? lineDisplayTotal(cart, line) : Number(line.cost.totalAmount.amount)} index={index} {...(isGiftLine(line) ? { photosOpen: giftPhotosOpen, setPhotosOpen: setGiftPhotosOpen } : {})} />)}</ul>
        {cart ? <div className={styles.extras}>
          <PincodeCheck showEstimate className="mt-3.5 p-3" />
        </div> : null}
        {cart ? <div className={styles.phoneDetails}>
          <PriceDetails cart={cart} />
          {totalNote}
          {reassurance}
        </div> : null}
      </div>
      <footer className={styles.summary}>
        {cart ? <PriceDetails cart={cart} /> : null}
        <div className={styles.total} aria-live="polite" aria-atomic="true"><span>Total</span><strong>{cart ? money(Number(cart.cost.totalAmount.amount) + (delivery ?? 0)) : "…"}</strong>{totalCaption ? <small className={cn(styles.totalCaption, !delivery && styles.free)}>{totalCaption}</small> : null}</div>
        {totalNote}
        {checkoutError ? <p role="alert" className={styles.error}>{checkoutError}</p> : null}
        <CheckoutPromises />
        {askGift && unprintedGift ? <div className={styles.giftPrompt}>
          <p role="alert">Your free prints need {GIFT_PHOTOS} photos. Add them now, or check out without the free prints.</p>
          <button type="button" className={styles.checkout} disabled={checkingOut} onClick={() => checkout(unprintedGift)}>{checkingOut ? "Opening checkout…" : "Checkout without free prints"}</button>
          <button type="button" className={styles.giftPromptAdd} disabled={checkingOut} onClick={() => { setAskGift(false); setGiftPhotosOpen(true); }}><ImageIcon className="size-4" aria-hidden="true" />Add {GIFT_PHOTOS} photos</button>
        </div> : <a href={cart?.checkoutUrl ?? "#"} aria-disabled={!cart?.checkoutUrl || checkingOut} aria-busy={checkingOut} className={styles.checkout} onClick={async (event) => {
          event.preventDefault();
          if (unprintedGift) setAskGift(true);
          else await checkout();
        }}><LockIcon className="size-4" aria-hidden="true" />{checkingOut ? "Opening checkout…" : "Checkout"}<ArrowRightIcon className="size-4" aria-hidden="true" /></a>}
        {reassurance}
      </footer>
    </>}
  </>;
}
