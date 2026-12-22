"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { useCart } from "@/components/cart/cart-provider";
import { GiftIcon } from "@/components/icons";
import { amountToMilestone, milestoneProgress } from "@/lib/marketing";
import { formatMoney } from "@/lib/money";
import {
  DEFAULT_GIFT_OPTION,
  GIFT_CHOICE_COOKIE,
  GIFT_PHOTOS,
  GIFT_OPTIONS,
  GIFT_THRESHOLD,
  giftOptionForLine,
  giftPhotoCount,
  giftHeld,
  giftQualifyingTotal,
  isGiftLine,
  type GiftOption,
} from "@/lib/offers";
import { setGiftPreference } from "@/lib/shopify/actions";
import type { Cart } from "@/lib/shopify/types";
import styles from "./cart-drawer.module.css";

/** The saved pick, read off the cookie so the choice shows without a round trip. */
function readGiftChoice(): string {
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${GIFT_CHOICE_COOKIE}=([^;]+)`),
  );
  return match?.[1] ?? DEFAULT_GIFT_OPTION;
}

/**
 * The free gift above the cart items: how far away it is, which pack, and
 * what is left to do once it is unlocked.
 */
export function GiftCard({
  cart,
  optionIds,
}: {
  cart: Cart;
  /** The packs that can be given right now. */
  optionIds: GiftOption["id"][];
}) {
  const { refresh } = useCart();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const saved = useSyncExternalStore(
    () => () => {},
    readGiftChoice,
    () => DEFAULT_GIFT_OPTION,
  );
  const [override, setOverride] = useState<string | null>(null);

  const options = GIFT_OPTIONS.filter((entry) => optionIds.includes(entry.id));
  const currency = cart.cost.totalAmount.currencyCode;
  if (options.length === 0 || currency !== "INR") return null;

  const gift = cart.lines.nodes.find(isGiftLine);
  const choice = gift ? giftOptionForLine(gift)?.id : (override ?? saved);
  const total = giftQualifyingTotal(cart);
  // A gift kept while posters were added counts as unlocked even if the
  // bigger bundle brought the paid total under the threshold.
  const held = giftHeld(cart);
  const remaining = held ? 0 : amountToMilestone(total, GIFT_THRESHOLD);
  const photos = gift ? giftPhotoCount(gift) : 0;
  const money = (amount: number) =>
    formatMoney({ amount: String(amount), currencyCode: currency });

  function choose(id: GiftOption["id"]) {
    setOverride(id);
    setError(null);
    startTransition(async () => {
      const result = await setGiftPreference(id);
      if (!result.ok) setError(result.message);
      await refresh();
    });
  }

  return (
    <section
      className={styles.rewardCard}
      aria-label="Free gift"
      aria-busy={pending}
      data-state={gift && photos >= GIFT_PHOTOS ? "added" : remaining === 0 ? "reached" : "progress"}
    >
      <div className={styles.rewardHeading}>
        <h3>
          <GiftIcon className="size-4" aria-hidden="true" />
          {GIFT_PHOTOS} free photo prints
        </h3>
        <span className={styles.rewardCount}>
          {held ? "Unlocked" : `${money(total)} / ${money(GIFT_THRESHOLD)}`}
        </span>
      </div>

      <p className={styles.rewardDescription}>
        {remaining > 0 ? (
          <>
            <strong>Add {money(remaining)} more</strong> to unlock your free
            prints.
          </>
        ) : gift && photos >= GIFT_PHOTOS ? (
          <strong>Your free prints are ready.</strong>
        ) : gift ? (
          <>
            <strong>Unlocked.</strong> Add {GIFT_PHOTOS} photos to the free
            pack in your cart.
          </>
        ) : (
          <>
            <strong>Unlocked.</strong> Pick a pack to add it to your cart.
          </>
        )}
      </p>

      <div
        role="progressbar"
        aria-label="Progress toward the free gift"
        aria-valuemin={0}
        aria-valuemax={GIFT_THRESHOLD}
        aria-valuenow={held ? GIFT_THRESHOLD : Math.min(total, GIFT_THRESHOLD)}
        className={styles.rewardTrack}
      >
        <span style={{ width: `${held ? 100 : milestoneProgress(total, GIFT_THRESHOLD) * 100}%` }} />
      </div>

      <div className={styles.giftChoices} role="group" aria-label="Choose your free prints">
        {options.map((entry) => (
          <button
            key={entry.id}
            type="button"
            disabled={pending}
            aria-pressed={entry.id === choice && (Boolean(gift) || remaining > 0)}
            onClick={() => {
              // Picking the pack already in the cart changes nothing.
              if (gift && entry.id === choice) return;
              // Below the threshold this only records the preference.
              choose(entry.id);
            }}
          >
            {gift || remaining > 0 ? entry.label : `Add ${entry.label.toLowerCase()}`}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    </section>
  );
}
