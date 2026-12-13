import type { Metadata } from "next";
import { AccountSettingsClient } from "./account-settings-client";

export const metadata: Metadata = {
  title: "Account settings | Legal Shaman",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AccountPage() {
  return <AccountSettingsClient />;
}
