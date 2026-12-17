import type { Metadata } from "next";
import { AccountSettingsClient } from "./account-settings-client";
import { SimpleHeader } from "@/components/v3/simple-header";
import { SimpleFooter } from "@/components/v3/simple-footer";
import { isV3SimpleShellEnabled } from "@/lib/v3/feature";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";

/** Root layout template already appends "| Legal Shaman". */
export const metadata: Metadata = {
  title: "Account settings",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AccountPage() {
  const simple = isV3SimpleShellEnabled();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {simple ? <SimpleHeader /> : <Header />}
      <div className="flex-1">
        <AccountSettingsClient />
      </div>
      {simple ? <SimpleFooter /> : <Footer />}
    </div>
  );
}
