"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";

import { fieldClass } from "@/components/account/field-class";
import { ChevronDownIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import {
  deleteAddress,
  saveAddress,
  setDefaultAddress,
  type FormState,
} from "@/lib/customer-account/actions";
import type { SavedAddress } from "@/lib/customer-account/customer";
import { INDIA_STATES } from "@/lib/india-states";

/**
 * The customer's saved addresses: add, edit, remove, and pick a default.
 * One form is open at a time, in place of the card being edited (or at the
 * end for a new one), so it is always clear which address is changing.
 */
export function AddressBook({
  addresses,
  defaultId,
}: {
  addresses: SavedAddress[];
  defaultId: string | null;
}) {
  /** The address being edited, "new" for a new one, or null. */
  const [editing, setEditing] = useState<string | null>(addresses.length === 0 ? "new" : null);
  const [notice, setNotice] = useState<string | null>(null);
  // The default first, as it's the one most people look for.
  const sorted = [...addresses].sort((a, b) => Number(b.id === defaultId) - Number(a.id === defaultId));

  const done = (message: string) => {
    setEditing(null);
    setNotice(message);
  };

  return (
    <div>
      {notice ? (
        <p role="status" className="mb-4 text-sm text-success">
          {notice}
        </p>
      ) : null}

      <ul className="grid gap-4 md:grid-cols-2">
        {sorted.map((address) =>
          editing === address.id ? (
            <li key={address.id} className="md:col-span-2">
              <AddressForm
                address={address}
                isDefault={address.id === defaultId}
                onCancel={() => setEditing(null)}
                onSaved={done}
              />
            </li>
          ) : (
            <li key={address.id}>
              <AddressCard
                address={address}
                isDefault={address.id === defaultId}
                busy={editing !== null}
                onEdit={() => {
                  setNotice(null);
                  setEditing(address.id);
                }}
                onChanged={setNotice}
              />
            </li>
          ),
        )}
      </ul>

      {editing === "new" ? (
        <div className="mt-4">
          <AddressForm
            address={null}
            isDefault={addresses.length === 0}
            onCancel={addresses.length > 0 ? () => setEditing(null) : null}
            onSaved={done}
          />
        </div>
      ) : (
        <button
          type="button"
          disabled={editing !== null}
          onClick={() => {
            setNotice(null);
            setEditing("new");
          }}
          className={buttonClass({ variant: "ghost", className: "mt-4" })}
        >
          Add a new address
        </button>
      )}
    </div>
  );
}

function AddressCard({
  address,
  isDefault,
  busy,
  onEdit,
  onChanged,
}: {
  address: SavedAddress;
  isDefault: boolean;
  busy: boolean;
  onEdit: () => void;
  onChanged: (message: string | null) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = (call: () => Promise<FormState>) => {
    setError(null);
    startTransition(async () => {
      const result = await call();
      if (result.status === "error") setError(result.message);
      else onChanged(result.status === "saved" ? result.message : null);
      setConfirming(false);
    });
  };

  return (
    <div className="flex h-full flex-col rounded-card border border-ink-200 bg-white p-5" aria-busy={pending}>
      {isDefault ? (
        <span className="mb-3 self-start rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">
          Default
        </span>
      ) : null}
      <address className="text-sm not-italic text-ink-700">
        {address.formatted.map((part, index) => (
          <span key={index} className={index === 0 ? "block font-medium text-ink-950" : "block"}>
            {part}
          </span>
        ))}
        {address.phoneNumber ? <span className="mt-1 block">{address.phoneNumber}</span> : null}
      </address>

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 text-sm font-medium">
        {confirming ? (
          <>
            <span className="text-ink-800">Remove this address?</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => deleteAddress(address.id))}
              className="text-brand-700 underline underline-offset-4"
            >
              {pending ? "Removing…" : "Yes, remove"}
            </button>
            <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="text-ink-600 underline underline-offset-4">
              Keep it
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy || pending} onClick={onEdit} className="text-ink-900 underline underline-offset-4 disabled:opacity-50">
              Edit
            </button>
            {isDefault ? null : (
              <button
                type="button"
                disabled={busy || pending}
                onClick={() => run(() => setDefaultAddress(address.id))}
                className="text-ink-900 underline underline-offset-4 disabled:opacity-50"
              >
                {pending ? "Saving…" : "Make default"}
              </button>
            )}
            <button
              type="button"
              disabled={busy || pending}
              onClick={() => setConfirming(true)}
              className="text-ink-600 underline underline-offset-4 disabled:opacity-50"
            >
              Remove
            </button>
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-brand-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The phone without "+91", as people type it. */
function localPhone(phone: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function AddressForm({
  address,
  isDefault,
  onCancel,
  onSaved,
}: {
  address: SavedAddress | null;
  isDefault: boolean;
  /** Null when there's nothing to go back to (no addresses yet). */
  onCancel: (() => void) | null;
  onSaved: (message: string) => void;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAddress, {
    status: "idle",
  });
  const id = useId();
  // Every field is held here: React clears a form after its action runs, and
  // a customer fixing one field shouldn't have to retype the rest.
  const [values, setValues] = useState({
    firstName: address?.firstName ?? "",
    lastName: address?.lastName ?? "",
    phone: localPhone(address?.phoneNumber ?? null),
    address1: address?.address1 ?? "",
    address2: address?.address2 ?? "",
    city: address?.city ?? "",
    zoneCode: address?.zoneCode ?? "",
    zip: address?.zip ?? "",
  });
  const [makeDefault, setMakeDefault] = useState(isDefault);
  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((previous) => ({ ...previous, [key]: event.target.value }));
  const invalid = (field: string) => (state.status === "error" && state.field === field) || undefined;

  // Once per save: the parent closes this form when told.
  const reported = useRef<FormState | null>(null);
  useEffect(() => {
    if (state.status === "saved" && reported.current !== state) {
      reported.current = state;
      onSaved(state.message);
    }
  }, [state, onSaved]);

  const field = (
    key: keyof typeof values,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label htmlFor={`${id}-${key}`} className="grid gap-1.5 text-sm font-medium text-ink-800">
      {label}
      <input
        id={`${id}-${key}`}
        name={key}
        value={values[key]}
        onChange={set(key)}
        disabled={pending}
        aria-invalid={invalid(key)}
        className={fieldClass}
        {...props}
      />
    </label>
  );

  return (
    <form
      action={action}
      aria-busy={pending}
      aria-label={address ? "Edit address" : "New address"}
      className="rounded-card border border-ink-300 bg-white p-5 sm:p-6"
    >
      <h3 className="text-sm font-semibold text-ink-950">{address ? "Edit address" : "New address"}</h3>
      {address ? <input type="hidden" name="id" value={address.id} /> : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {field("firstName", "First name", { autoComplete: "given-name", required: true, maxLength: 60 })}
        {field("lastName", "Last name", { autoComplete: "family-name", maxLength: 60 })}
        <div className="sm:col-span-2">
          {field("phone", "Phone number", {
            type: "tel",
            inputMode: "tel",
            autoComplete: "tel-national",
            required: true,
            maxLength: 20,
            placeholder: "10-digit mobile number",
          })}
        </div>
        <div className="sm:col-span-2">
          {field("address1", "House number and street", { autoComplete: "address-line1", required: true, maxLength: 120 })}
        </div>
        <div className="sm:col-span-2">
          {field("address2", "Area, landmark (optional)", { autoComplete: "address-line2", maxLength: 120 })}
        </div>
        {field("city", "City", { autoComplete: "address-level2", required: true, maxLength: 60 })}
        <label htmlFor={`${id}-zoneCode`} className="grid gap-1.5 text-sm font-medium text-ink-800">
          State
          <span className="relative">
            <select
              id={`${id}-zoneCode`}
              name="zoneCode"
              value={values.zoneCode}
              onChange={set("zoneCode")}
              disabled={pending}
              required
              autoComplete="address-level1"
              aria-invalid={invalid("zoneCode")}
              className={`${fieldClass} appearance-none pr-10`}
            >
              <option value="" disabled>
                Choose a state
              </option>
              {INDIA_STATES.map((state) => (
                <option key={state.code} value={state.code}>
                  {state.name}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          </span>
        </label>
        {field("zip", "PIN code", {
          inputMode: "numeric",
          autoComplete: "postal-code",
          required: true,
          maxLength: 6,
          pattern: "[0-9]{6}",
        })}
        <div className="flex items-end">
          <p className="pb-3 text-sm text-ink-600">India</p>
        </div>
      </div>

      {isDefault ? null : (
        <label className="mt-4 flex items-center gap-2 text-sm text-ink-800">
          <input
            type="checkbox"
            name="makeDefault"
            checked={makeDefault}
            onChange={(event) => setMakeDefault(event.target.checked)}
            disabled={pending}
            className="size-4 accent-brand-500"
          />
          Make this my default address
        </label>
      )}
      {isDefault ? <input type="hidden" name="makeDefault" value="on" /> : null}

      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass({ variant: "secondary" })}>
          {pending ? "Saving…" : address ? "Save address" : "Add address"}
        </button>
        {onCancel ? (
          <button type="button" disabled={pending} onClick={onCancel} className="text-sm font-medium text-ink-600 underline underline-offset-4">
            Cancel
          </button>
        ) : null}
        {state.status === "error" ? (
          <p role="alert" className="text-sm text-brand-700">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
