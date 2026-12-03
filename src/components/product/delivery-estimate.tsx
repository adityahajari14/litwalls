"use client";

import { TruckIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { usePincodeDelivery } from "@/lib/delivery-pincode";
import { deliveryEstimate, FREE_SHIPPING_THRESHOLD } from "@/lib/marketing";
import { formatMoney } from "@/lib/money";

/**
 * The delivery promise, directly under the buy button. A concrete date range
 * beats "3–6 days" because the customer doesn't have to count. Shows the date
 * for the shopper's PIN code once they have checked one, else the general range.
 */
export function DeliveryEstimate({ className }: { className?: string }) {
  const exact = usePincodeDelivery();
  const range = exact?.range ?? deliveryEstimate().range;

  const threshold = formatMoney({
    amount: String(FREE_SHIPPING_THRESHOLD),
    currencyCode: "INR",
  });

  return (
    <div className={cn("rounded-card bg-ink-50 p-4 text-sm text-ink-700", className)}>
      <p className="flex items-start gap-3 text-pretty">
        <TruckIcon className="mt-0.5 size-5 shrink-0 text-brand-500" />
        <span>
          Order today and it should reach {exact ? exact.pincode : "you"}{" "}
          {/* The page is cached, so its date can differ from the browser's. */}
          <span className="font-semibold text-ink-950" suppressHydrationWarning>
            {range}
          </span>
          . Free
          delivery over {threshold}.
        </span>
      </p>
    </div>
  );
}
