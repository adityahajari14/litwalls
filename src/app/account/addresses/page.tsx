import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccountShell, contactOf, firstNameOf } from "@/components/account/account-shell";
import { AddressBook } from "@/components/account/address-book";
import { getProfile } from "@/lib/customer-account/customer";

export const metadata: Metadata = {
  title: "Your addresses",
  robots: { index: false, follow: false },
};

export default async function AddressesPage() {
  const profile = await getProfile();
  if (!profile) redirect("/account/login");

  return (
    <AccountShell name={firstNameOf(profile)} contact={contactOf(profile)} active="addresses">
      <h2 className="font-display text-3xl text-ink-950">Saved addresses</h2>
      <p className="mt-1 mb-6 max-w-2xl text-sm text-ink-600">
        Keep the places you send posters to. Checkout remembers the addresses you
        use there by phone number, so you can also add a new one when you order.
      </p>
      <AddressBook addresses={profile.addresses.nodes} defaultId={profile.defaultAddress?.id ?? null} />
    </AccountShell>
  );
}
