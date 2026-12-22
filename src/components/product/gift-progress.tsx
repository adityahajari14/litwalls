"use client";

import { useCart } from "@/components/cart/cart-provider";
import { amountToMilestone, milestoneProgress } from "@/lib/marketing";
import { formatMoney } from "@/lib/money";
import { GIFT_THRESHOLD, giftHeld, giftQualifyingTotal } from "@/lib/offers";

/**
 * Shows progress within the gift offer when there is a qualifying cart amount
 * below the threshold.
 */
export function GiftProgress() {
  const { cart } = useCart();

  if (!cart || cart.cost.totalAmount.currencyCode !== "INR") return null;
  // Already in the cart and kept while posters are added: nothing to go.
  if (giftHeld(cart)) return null;

  const amount = giftQualifyingTotal(cart);
  if (amount <= 0) return null;

  const remaining = amountToMilestone(amount, GIFT_THRESHOLD);
  if (remaining === 0) return null;

  const progress = milestoneProgress(amount, GIFT_THRESHOLD);
  const remainingAmount = formatMoney({ amount: String(remaining), currencyCode: "INR" });

  return (
    <div className="mt-2.5 space-y-1.5 pl-6.5">
      <p className="text-xs font-semibold text-brand-800">{remainingAmount} to go</p>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={GIFT_THRESHOLD}
        aria-valuenow={Math.min(amount, GIFT_THRESHOLD)}
        aria-label="Progress toward the free gift"
        aria-valuetext={`${remainingAmount} to go`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-brand-200"
      >
        <div
          className="h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out-soft"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
    </div>
  );
}
