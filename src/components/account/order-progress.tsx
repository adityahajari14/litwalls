import { CheckIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { ORDER_STAGES, type OrderProgress } from "@/lib/order-status";

const TONES: Record<OrderProgress["tone"], string> = {
  progress: "bg-brand-50 text-brand-700",
  done: "bg-success/10 text-success",
  cancelled: "bg-ink-100 text-ink-600",
  attention: "bg-brand-100 text-brand-800",
};

/** The status as a small pill: "Shipped", "Delivered" … */
export function OrderBadge({ progress, className }: { progress: OrderProgress; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
        TONES[progress.tone],
        className,
      )}
    >
      {progress.label}
    </span>
  );
}

/**
 * Confirmed → Printing → Shipped → Delivered, with the current step marked.
 * A cancelled order has left that path, so it gets the badge alone.
 */
export function OrderSteps({ progress }: { progress: OrderProgress }) {
  if (!progress.stage) return null;
  const current = ORDER_STAGES.findIndex((entry) => entry.stage === progress.stage);

  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="Order progress">
      {ORDER_STAGES.map((entry, index) => {
        const done = index <= current;
        return (
          <li
            key={entry.stage}
            aria-current={index === current ? "step" : undefined}
            className="flex flex-col gap-2"
          >
            <span
              className={cn(
                "h-1.5 rounded-full",
                done ? (progress.tone === "done" ? "bg-success" : "bg-brand-500") : "bg-ink-200",
              )}
            />
            <span
              className={cn(
                "flex items-center gap-1 text-[11px] leading-tight sm:text-xs",
                done ? "font-medium text-ink-900" : "text-ink-500",
              )}
            >
              {done ? <CheckIcon className="hidden size-3 shrink-0 sm:block" aria-hidden="true" /> : null}
              {entry.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
