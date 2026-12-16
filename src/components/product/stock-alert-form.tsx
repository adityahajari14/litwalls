"use client";

import { useState, useTransition } from "react";

import { ArrowRightIcon, CheckIcon } from "@/components/icons";
import { subscribeToStockAlert } from "@/lib/shopify/actions";

export function StockAlertForm({ productHandle }: { productHandle: string }) {
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const errorId = `stock-alert-error-${productHandle}`;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");

    startTransition(async () => {
      try {
        const result = await subscribeToStockAlert(email, productHandle);
        if (result.ok) setSaved(true);
        else setError(result.message);
      } catch {
        setError("We couldn't save your email. Please try again.");
      }
    });
  }

  if (saved) {
    return (
      <div role="status" className="mt-3 flex items-start gap-2.5 rounded-card border border-success/30 bg-success/5 px-4 py-3">
        <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
        <p className="text-sm text-ink-700 text-pretty">We&apos;ll email you when this poster is back in stock.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3" aria-busy={pending}>
      <div className="flex gap-2">
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError("");
          }}
          disabled={pending}
          placeholder="you@email.com"
          aria-label="Email address"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className="h-11 w-full min-w-0 rounded-full border border-ink-300 bg-paper px-4 text-base text-ink-900 placeholder:text-ink-500 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60 sm:text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label={pending ? "Saving restock alert" : "Notify me when back in stock"}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-ink-950 text-white transition-colors hover:bg-brand-600 disabled:opacity-60"
        >
          <ArrowRightIcon aria-hidden="true" className="size-4" />
        </button>
      </div>
      {error && <p id={errorId} role="alert" className="mt-2 text-sm text-brand-700">{error}</p>}
    </form>
  );
}
