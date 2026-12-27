import { CheckIcon, TruckIcon } from "@/components/icons";
import {
  amountToFreeShipping,
  freeShippingProgress,
  FREE_SHIPPING_THRESHOLD,
} from "@/lib/marketing";
import { formatMoney } from "@/lib/money";
import type { Money } from "@/lib/shopify/types";
import styles from "./cart-drawer.module.css";

/**
 * "Add ₹120 more for free delivery", driven by the real cart subtotal.
 *
 * The threshold is a real Shopify shipping rate and the gap is real
 * arithmetic, so this is a nudge, not a manufactured urgency — the customer
 * can act on it and the promise holds at checkout.
 *
 * Takes cart.cost.subtotalAmount deliberately: that figure is already net of
 * any bundle discount, and Shopify's own free-shipping rate is evaluated
 * against what the customer actually pays. Passing the full-price sum here
 * would promise free shipping the checkout then refuses.
 *
 * Looks like the other reward cards in the drawer, and like an applied bundle
 * once it is earned. What delivery costs until then is in the order summary.
 */
export function FreeShippingBar({ subtotal }: { subtotal: Money }) {
  // The threshold is set in rupees, so this only means anything for an INR
  // cart. Rather than compare across currencies, say nothing.
  if (subtotal.currencyCode !== "INR") return null;

  const amount = Number(subtotal.amount);
  const remaining = amountToFreeShipping(amount);
  const money = (value: number) =>
    formatMoney({ amount: String(value), currencyCode: subtotal.currencyCode });

  if (remaining === 0) {
    return (
      <p className={styles.appliedBundle}>
        <CheckIcon className="size-4" aria-hidden="true" />
        Your order qualifies for free delivery.
      </p>
    );
  }

  return (
    <section className={styles.rewardCard} aria-label="Free delivery">
      <div className={styles.rewardHeading}>
        <h3>
          <TruckIcon className="size-4" aria-hidden="true" />
          <span>Free delivery</span>
        </h3>
        <span className={styles.rewardCount}>
          {money(amount)} / {money(FREE_SHIPPING_THRESHOLD)}
        </span>
      </div>

      <p className={styles.rewardDescription}>
        <strong>Add {money(remaining)} more</strong> for free delivery.
      </p>

      <div
        role="progressbar"
        aria-label="Progress toward free delivery"
        aria-valuemin={0}
        aria-valuemax={FREE_SHIPPING_THRESHOLD}
        aria-valuenow={amount}
        aria-valuetext={`${money(remaining)} away from free delivery`}
        className={styles.rewardTrack}
      >
        <span style={{ width: `${freeShippingProgress(amount) * 100}%` }} />
      </div>
    </section>
  );
}
