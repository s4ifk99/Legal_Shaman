import { Suspense } from "react";
import { UpgradeClient } from "./upgrade-client";
import { CASE_MANAGER_DISPLAY_NAME } from "@/lib/case-manager/config";

/** Root layout template already appends "| Legal Shaman". */
export const metadata = { title: CASE_MANAGER_DISPLAY_NAME };

export default function CaseManagerUpgradePage() {
  return (
    <Suspense fallback={<main className="p-6">Loading…</main>}>
      <UpgradeClient />
    </Suspense>
  );
}
