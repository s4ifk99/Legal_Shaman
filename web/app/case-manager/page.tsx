import { Suspense } from "react";
import { CasesClient } from "./cases-client";

/** Root layout template already appends "| Legal Shaman". */
export const metadata = { title: "Your cases" };

export default function CaseManagerHome() {
  return (
    <Suspense fallback={<main className="p-6">Loading…</main>}>
      <CasesClient />
    </Suspense>
  );
}
