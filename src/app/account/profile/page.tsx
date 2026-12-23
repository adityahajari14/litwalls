import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell, contactOf, firstNameOf } from "@/components/account/account-shell";
import { NameForm } from "@/components/account/name-form";
import { SUPPORT_EMAIL } from "@/lib/company";
import { getProfile } from "@/lib/customer-account/customer";

export const metadata: Metadata = {
  title: "Your profile",
  robots: { index: false, follow: false },
};

export default async function ProfilePage() {
  const profile = await getProfile();
  if (!profile) redirect("/account/login");

  return (
    <AccountShell name={firstNameOf(profile)} contact={contactOf(profile)} active="profile">
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="name-heading" className="rounded-card border border-ink-200 bg-white p-5 sm:p-6">
          <h2 id="name-heading" className="font-display text-3xl text-ink-950">
            Your name
          </h2>
          <p className="mt-1 mb-5 text-sm text-ink-600">Used on your account and order emails.</p>
          <NameForm firstName={profile.firstName ?? ""} lastName={profile.lastName ?? ""} />
        </section>

        <section aria-labelledby="contact-heading" className="rounded-card border border-ink-200 bg-white p-5 sm:p-6">
          <h2 id="contact-heading" className="font-display text-3xl text-ink-950">
            Contact
          </h2>
          <dl className="mt-4 grid gap-4 text-sm">
            <div>
              <dt className="font-medium text-ink-800">Email</dt>
              <dd className="mt-0.5 break-all text-ink-600">
                {profile.emailAddress?.emailAddress ?? "Not added"}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-ink-800">Phone</dt>
              <dd className="mt-0.5 text-ink-600">{profile.phoneNumber?.phoneNumber ?? "Not added"}</dd>
            </div>
          </dl>
          <p className="mt-5 text-sm text-ink-600">
            You sign in with your email, so it can&apos;t be changed here. To change
            it, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-brand-700 underline underline-offset-4">
              {SUPPORT_EMAIL}
            </a>
            . Your saved delivery addresses are under{" "}
            <Link href="/account/addresses" className="font-medium text-brand-700 underline underline-offset-4">
              Addresses
            </Link>
            .
          </p>
        </section>
      </div>
    </AccountShell>
  );
}
