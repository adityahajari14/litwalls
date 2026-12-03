"use client";

import { useId, useState } from "react";

import { SUPPORT_EMAIL } from "@/lib/company";
import { CheckIcon, TruckIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import {
  fetchDelivery,
  savePincode,
  usePincodeDelivery,
  useSavedPincode,
} from "@/lib/delivery-pincode";
import { deliveryEstimate } from "@/lib/marketing";

type Result =
  | { state: "serviceable"; estimated: boolean; range: string }
  | { state: "unserviceable" }
  | { state: "error"; message: string };

/**
 * "Deliver to 560001?" — the interaction every Indian shopper expects.
 *
 * The national date range above this is honest but unverifiable from the
 * shopper's side; typing a PIN and getting their own date back is what turns
 * it from a claim into a promise. Backed by Shiprocket's real courier
 * serviceability, and it falls back to the national range rather than an
 * error when that is unavailable — see /api/serviceability.
 *
 * The PIN is kept in localStorage, not a cookie: it is a convenience for this
 * browser, it never needs to reach the server on its own, and remembering it
 * means the second product page answers the question before it is asked.
 */
export function PincodeCheck({
  className,
  showEstimate = false,
}: {
  className?: string;
  /**
   * Show a date before anything is checked: the remembered PIN code's, else the
   * general range. For places with no delivery line of their own (the cart).
   */
  showEstimate?: boolean;
}) {
  const saved = useSavedPincode();
  const exact = usePincodeDelivery();
  // The cart drawer can be open over a product page that has its own checker.
  const inputId = useId();

  // Null until the shopper types, so the field can show their remembered PIN
  // without that value becoming a second piece of state to keep in sync.
  const [typed, setTyped] = useState<string | null>(null);
  const pincode = typed ?? saved;

  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  async function check(value: string) {
    if (!/^[1-9][0-9]{5}$/.test(value)) {
      setResult({ state: "error", message: "Enter a valid 6-digit PIN code." });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const data = await fetchDelivery(value);

      if (!data.ok) {
        setResult({
          state: "error",
          message: data.message ?? "Couldn't check that PIN code.",
        });
        return;
      }

      if (!data.serviceable || !data.range) {
        setResult({ state: "unserviceable" });
        return;
      }

      savePincode(value);

      setResult({
        state: "serviceable",
        estimated: data.estimated,
        range: data.range,
      });
    } catch {
      setResult({
        state: "error",
        message: "Couldn't reach our courier just now. Try again in a moment.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={cn("@container rounded-card border border-ink-200 bg-white p-4", className)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void check(pincode.trim());
        }}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @min-[24rem]:grid-cols-[auto_minmax(0,1fr)_auto]"
      >
        <label
          htmlFor={inputId}
          className="col-span-2 flex items-center gap-2 text-sm font-medium text-ink-900 @min-[24rem]:col-span-1"
        >
          <TruckIcon className="size-5 shrink-0 text-brand-500" />
          Deliver to
        </label>
        <input
          id={inputId}
          name="pincode"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={pincode}
          onChange={(event) => {
            setTyped(event.target.value.replace(/\D/g, ""));
            setResult(null);
          }}
          placeholder="PIN code"
          className="h-10 w-full min-w-0 rounded-card border border-ink-200 bg-white px-3 text-sm text-ink-900 tabular-nums placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || pincode.length !== 6}
          className="h-10 shrink-0 rounded-card px-3 text-sm font-medium text-brand-600 transition-colors hover:bg-brand-50 disabled:pointer-events-none disabled:text-ink-300"
        >
          {loading ? "Checking…" : "Check"}
        </button>
      </form>

      {result ? (
        <p
          aria-live="polite"
          className={cn(
            "mt-3 flex items-start gap-2 text-sm text-pretty",
            result.state === "serviceable" ? "text-ink-700" : "text-ink-600",
          )}
        >
          {result.state === "serviceable" ? (
            <>
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
              <span>
                {result.estimated ? "Delivery by" : "Usual delivery:"}{" "}
                <span className="font-semibold text-ink-950">
                  {result.range}
                </span>
              </span>
            </>
          ) : result.state === "unserviceable" ? (
            <span>
              We can&apos;t deliver to that PIN code yet. Email{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-medium text-brand-600 underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>{" "}
              and we&apos;ll see what we can do.
            </span>
          ) : (
            <span>{result.message}</span>
          )}
        </p>
      ) : showEstimate && !loading && typed === null ? (
        <p className="mt-3 text-sm text-ink-700">
          {exact ? `Arrives at ${exact.pincode}` : "Estimated arrival"}{" "}
          <span className="font-semibold text-ink-950">
            {exact?.range ?? deliveryEstimate().range}
          </span>
        </p>
      ) : null}
    </div>
  );
}
