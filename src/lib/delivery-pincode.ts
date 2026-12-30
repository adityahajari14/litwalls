import { useEffect, useSyncExternalStore } from "react";

/**
 * The shopper's PIN code, remembered in this browser and shared by the product
 * page and the cart so both quote the same date.
 */
const STORAGE_KEY = "litwalls:pincode";
const CHANGE_EVENT = "litwalls:pincode-change";

export type DeliveryAnswer =
  | { ok: false; message?: string }
  | {
      ok: true;
      serviceable: boolean;
      /** True when the range was worked out for this PIN code. */
      estimated: boolean;
      range: string | null;
    };

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    // Private mode throws on access. Same as a first visit.
    return "";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Empty during server rendering and until the shopper has checked a PIN. */
export function useSavedPincode() {
  return useSyncExternalStore(subscribe, read, () => "");
}

export function savePincode(pincode: string) {
  try {
    localStorage.setItem(STORAGE_KEY, pincode);
  } catch {
    // A remembered PIN is a nicety, not a requirement.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

type PincodeDelivery = { pincode: string; range: string };

/**
 * The latest date worked out for a PIN code. Every lookup writes it, so the
 * line under the buy button, the PIN checker and the cart can't quote
 * different dates.
 */
let latest: PincodeDelivery | null = null;

/** Whether the last PIN code checked is one we can't deliver to. */
let undeliverable = false;

export async function fetchDelivery(
  pincode: string,
  signal?: AbortSignal,
): Promise<DeliveryAnswer> {
  const response = await fetch(
    `/api/serviceability?pincode=${encodeURIComponent(pincode)}`,
    { signal },
  );
  const data: DeliveryAnswer = await response.json();

  if (data.ok) {
    undeliverable = !data.serviceable;
    latest =
      data.estimated && data.range ? { pincode, range: data.range } : null;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return data;
}

/** True after a PIN code came back as one we can't deliver to: promise no date then. */
export function useUndeliverable() {
  return useSyncExternalStore(subscribe, () => undeliverable, () => false);
}

/**
 * The delivery date for the remembered PIN code. Null until there is one, which
 * is the cue to show the general range instead.
 */
export function usePincodeDelivery() {
  const pincode = useSavedPincode();
  const answer = useSyncExternalStore(subscribe, () => latest, () => null);

  useEffect(() => {
    if (!pincode || latest?.pincode === pincode) return;
    const controller = new AbortController();
    // The general range stays on screen if this fails.
    fetchDelivery(pincode, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [pincode]);

  return answer?.pincode === pincode ? answer : null;
}
