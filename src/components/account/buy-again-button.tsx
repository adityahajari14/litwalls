"use client";

import { useState, useTransition } from "react";

import { useCart } from "@/components/cart/cart-provider";
import { trackGaCartLineChange } from "@/lib/analytics/google-analytics";
import { trackMetaCartLineAdd } from "@/lib/analytics/meta-pixel";
import { trackCartLinesAdd } from "@/lib/analytics/shopify";
import { cn } from "@/lib/cn";
import { isGiftLine } from "@/lib/offers";
import { buyAgain } from "@/lib/shopify/actions";

/**
 * Puts an order's posters back in the cart and opens it. Says plainly what
 * couldn't come back (custom prints, anything sold out) rather than leaving
 * the customer to spot it.
 */
export function BuyAgainButton({
  orderId,
  className,
  compact = false,
}: {
  /** The number in the order's page address. */
  orderId: string;
  className?: string;
  /** A text link in a list, rather than a full button. */
  compact?: boolean;
}) {
  const { refresh, open } = useCart();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  function run() {
    setMessage(null);
    startTransition(async () => {
      const result = await buyAgain(orderId);
      const custom = (result.skipped ?? []).filter((entry) => entry.reason === "custom").length;
      const gone = (result.skipped ?? []).filter((entry) => entry.reason === "unavailable").length;
      const notes = [
        custom > 0
          ? `${custom === 1 ? "A custom print needs" : `${custom} custom prints need`} your artwork again, so ${custom === 1 ? "it wasn't" : "they weren't"} added.`
          : null,
        gone > 0 ? `${gone === 1 ? "One poster is" : `${gone} posters are`} no longer available.` : null,
      ].filter(Boolean);

      if (!result.ok) {
        setMessage({ text: result.message, error: true });
        return;
      }
      const cart = await refresh();
      if (cart) {
        // Lines already in the cart only gain the copies added here.
        const added = result.lines.flatMap(({ merchandiseId, quantity }) => {
          const line = cart.lines.nodes.find(
            (node) => node.merchandise.id === merchandiseId && !isGiftLine(node),
          );
          return line ? [{ line, quantity }] : [];
        });
        trackCartLinesAdd(cart, added);
        for (const { line, quantity } of added) {
          trackMetaCartLineAdd(line, quantity);
          trackGaCartLineChange(line, quantity);
        }
      }
      open();
      setMessage(
        notes.length > 0
          ? { text: `Added to your cart. ${notes.join(" ")}`, error: false }
          : null,
      );
    });
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className={
          compact
            ? "text-left text-sm font-medium text-ink-800 underline underline-offset-4 hover:text-ink-950 disabled:opacity-60"
            : "inline-flex h-11 items-center justify-center rounded-card border border-ink-300 px-5 text-sm font-medium text-ink-900 transition-colors hover:border-ink-950 disabled:opacity-60"
        }
      >
        {pending ? "Adding…" : "Buy again"}
      </button>
      {message ? (
        <p role={message.error ? "alert" : "status"} className={cn("max-w-xs text-xs", message.error ? "text-brand-700" : "text-ink-600")}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
