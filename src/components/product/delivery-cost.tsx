import { CashIcon, TruckIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { deliveryFee } from "@/lib/marketing";
import { COD_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/offers";

/**
 * What delivery costs for the choice on the page, right under its price, so
 * nobody has to reach checkout to find out. `subtotal` is what that choice
 * comes to after any bundle, the figure free delivery is judged on.
 */
export function DeliveryCost({
  subtotal,
  currencyCode,
  className,
}: {
  subtotal: number;
  currencyCode: string;
  className?: string;
}) {
  // The rate and the threshold are rupee amounts.
  const fee = currencyCode === "INR" ? deliveryFee(subtotal) : null;

  return (
    <ul className={cn("space-y-1 text-[13px]/5 text-ink-600", className)}>
      <li className="flex items-start gap-2">
        <TruckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-500" />
        <span>
          {fee === null ? (
            "Delivery calculated at checkout"
          ) : fee === 0 ? (
            <span className="font-medium text-success">Free delivery</span>
          ) : (
            <>
              <span className="font-medium text-ink-900">Delivery ₹{fee}</span>, free from ₹{FREE_SHIPPING_THRESHOLD}
            </>
          )}
        </span>
      </li>
      <li className="flex items-start gap-2">
        <CashIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-500" />
        <span>
          <span className="font-medium text-ink-900">Cash on delivery</span> available, ₹{COD_FEE} fee
        </span>
      </li>
    </ul>
  );
}
