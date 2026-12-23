"use server";

import { revalidatePath } from "next/cache";

import {
  CustomerAccountError,
  customerAccountFetch,
  NotAuthenticatedError,
} from "@/lib/customer-account/client";
import {
  CREATE_ADDRESS,
  DELETE_ADDRESS,
  UPDATE_ADDRESS,
  UPDATE_NAME,
} from "@/lib/customer-account/queries";
import { INDIA_STATES } from "@/lib/india-states";

/**
 * What the signed-in customer can change about their account: their name and
 * their saved addresses. Every call is made with their own session, so it can
 * only ever touch their own account.
 */

export type FormState =
  | { status: "idle" }
  | { status: "saved"; message: string }
  | { status: "error"; message: string; field?: string };

type UserError = { field: string[] | null; message: string };

const SIGNED_OUT: FormState = {
  status: "error",
  message: "You've been signed out. Sign in again to make changes.",
};
const FAILED: FormState = {
  status: "error",
  message: "That didn't save. Please try again.",
};

function failure(error: unknown): FormState {
  if (error instanceof NotAuthenticatedError) return SIGNED_OUT;
  console.error("Account change failed", error instanceof CustomerAccountError ? error.message : error);
  return FAILED;
}

function text(form: FormData, key: string, max = 100): string {
  return String(form.get(key) ?? "").trim().slice(0, max);
}

function refresh() {
  revalidatePath("/account", "layout");
}

export async function updateName(_previous: FormState, form: FormData): Promise<FormState> {
  const firstName = text(form, "firstName", 60);
  const lastName = text(form, "lastName", 60);
  if (!firstName) return { status: "error", field: "firstName", message: "Enter your first name." };

  try {
    const data = await customerAccountFetch<{ customerUpdate: { userErrors: UserError[] } }>(
      UPDATE_NAME,
      { input: { firstName, lastName } },
    );
    const [problem] = data.customerUpdate.userErrors;
    if (problem) return { status: "error", message: problem.message };
    refresh();
    return { status: "saved", message: "Name saved." };
  } catch (error) {
    return failure(error);
  }
}

/** An address form's fields, checked; or the first thing wrong with them. */
type AddressInput = {
  firstName: string;
  lastName: string;
  address1: string;
  address2: string;
  city: string;
  zoneCode: string;
  zip: string;
  territoryCode: string;
  phoneNumber: string;
};

function readAddress(form: FormData): { error: FormState } | { address: AddressInput } {
  const phoneDigits = text(form, "phone", 20).replace(/\D/g, "");
  const phone = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : "";
  const address = {
    firstName: text(form, "firstName", 60),
    lastName: text(form, "lastName", 60),
    address1: text(form, "address1", 120),
    address2: text(form, "address2", 120),
    city: text(form, "city", 60),
    zoneCode: text(form, "zoneCode", 4),
    zip: text(form, "zip", 6),
    territoryCode: "IN",
    phoneNumber: phone ? `+91${phone}` : "",
  };

  const problems: [string, boolean, string][] = [
    ["firstName", !address.firstName, "Enter a first name."],
    ["phone", !phone, "Enter a 10-digit phone number for the courier."],
    ["address1", !address.address1, "Enter the house number and street."],
    ["city", !address.city, "Enter the city."],
    ["zoneCode", !INDIA_STATES.some((state) => state.code === address.zoneCode), "Choose a state."],
    ["zip", !/^[1-9]\d{5}$/.test(address.zip), "Enter the 6-digit PIN code."],
  ];
  const problem = problems.find(([, wrong]) => wrong);
  return problem
    ? { error: { status: "error", field: problem[0], message: problem[2] } }
    : { address };
}

export async function saveAddress(_previous: FormState, form: FormData): Promise<FormState> {
  const id = text(form, "id", 200);
  const makeDefault = form.get("makeDefault") === "on";
  const read = readAddress(form);
  if ("error" in read) return read.error;

  try {
    if (id) {
      const data = await customerAccountFetch<{ customerAddressUpdate: { userErrors: UserError[] } }>(
        UPDATE_ADDRESS,
        { addressId: id, address: read.address, defaultAddress: makeDefault || undefined },
      );
      const [problem] = data.customerAddressUpdate.userErrors;
      if (problem) return { status: "error", message: problem.message };
    } else {
      const data = await customerAccountFetch<{ customerAddressCreate: { userErrors: UserError[] } }>(
        CREATE_ADDRESS,
        { address: read.address, defaultAddress: makeDefault },
      );
      const [problem] = data.customerAddressCreate.userErrors;
      if (problem) return { status: "error", message: problem.message };
    }
    refresh();
    return { status: "saved", message: id ? "Address updated." : "Address added." };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteAddress(id: string): Promise<FormState> {
  if (typeof id !== "string" || !id) return FAILED;
  try {
    const data = await customerAccountFetch<{ customerAddressDelete: { userErrors: UserError[] } }>(
      DELETE_ADDRESS,
      { addressId: id },
    );
    const [problem] = data.customerAddressDelete.userErrors;
    if (problem) return { status: "error", message: problem.message };
    refresh();
    return { status: "saved", message: "Address removed." };
  } catch (error) {
    return failure(error);
  }
}

export async function setDefaultAddress(id: string): Promise<FormState> {
  if (typeof id !== "string" || !id) return FAILED;
  try {
    const data = await customerAccountFetch<{ customerAddressUpdate: { userErrors: UserError[] } }>(
      UPDATE_ADDRESS,
      { addressId: id, defaultAddress: true },
    );
    const [problem] = data.customerAddressUpdate.userErrors;
    if (problem) return { status: "error", message: problem.message };
    refresh();
    return { status: "saved", message: "Default address updated." };
  } catch (error) {
    return failure(error);
  }
}
