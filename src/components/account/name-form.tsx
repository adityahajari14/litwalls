"use client";

import { useActionState, useId, useState } from "react";

import { fieldClass } from "@/components/account/field-class";
import { buttonClass } from "@/components/ui/button";
import { updateName, type FormState } from "@/lib/customer-account/actions";

export function NameForm({
  firstName: initialFirst,
  lastName: initialLast,
}: {
  firstName: string;
  lastName: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateName, {
    status: "idle",
  });
  const id = useId();
  // Kept here so a failed save doesn't clear what was typed.
  const [firstName, setFirstName] = useState(initialFirst);
  const [lastName, setLastName] = useState(initialLast);
  const unchanged = firstName.trim() === initialFirst && lastName.trim() === initialLast;

  return (
    <form action={action} className="grid gap-4" aria-busy={pending}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-first`} className="grid gap-1.5 text-sm font-medium text-ink-800">
          First name
          <input
            id={`${id}-first`}
            name="firstName"
            autoComplete="given-name"
            maxLength={60}
            required
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            disabled={pending}
            aria-invalid={(state.status === "error" && state.field === "firstName") || undefined}
            className={fieldClass}
          />
        </label>
        <label htmlFor={`${id}-last`} className="grid gap-1.5 text-sm font-medium text-ink-800">
          Last name
          <input
            id={`${id}-last`}
            name="lastName"
            autoComplete="family-name"
            maxLength={60}
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            disabled={pending}
            className={fieldClass}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || unchanged} className={buttonClass({ variant: "secondary" })}>
          {pending ? "Saving…" : "Save name"}
        </button>
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "text-sm text-brand-700" : "text-sm text-success"}
        >
          {state.status === "idle" ? null : state.message}
        </p>
      </div>
    </form>
  );
}
