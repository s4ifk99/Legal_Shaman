import { Suspense } from "react";
import { UpgradeClient } from "./upgrade-client";

export const metadata = { title: "Case Manager | Legal Shaman" };

export default function CaseManagerUpgradePage() {
  return (
    <Suspense fallback={<main className="p-6">Loading…</main>}>
      <UpgradeClient />
    </Suspense>
  );
}
