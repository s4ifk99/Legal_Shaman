import { Suspense } from "react";
import { CasesClient } from "./cases-client";

export const metadata = { title: "Your cases | Legal Shaman" };

export default function CaseManagerHome() {
  return (
    <Suspense fallback={<main className="p-6">Loading…</main>}>
      <CasesClient />
    </Suspense>
  );
}
