"use client";

import { useEffect, type ReactNode } from "react";
import { SimpleHeader } from "@/components/v3/simple-header";
import { SimpleFooter } from "@/components/v3/simple-footer";
import { ThirdEyeShell } from "@/components/v3/third-eye-shell";
import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";

/** V3 Ask the Shaman agent shell (Rothko + document-aware chat). */
export function AskTheShamanV3({
  belowFold,
  initialQuery = "",
}: {
  belowFold?: ReactNode;
  /** Prefills the composer from `/ask-the-shaman?q=…` (e.g. guide search A/B). */
  initialQuery?: string;
} = {}) {
  useEffect(() => {
    captureProductEvent(JOURNEY_EVENTS.shamanOpened, {
      path: "/ask-the-shaman",
      has_prefill: Boolean(initialQuery.trim()),
      prefill_len: initialQuery.trim().length,
    });
  }, [initialQuery]);

  return (
    <div className="relative flex h-dvh max-h-dvh flex-col overflow-hidden bg-transparent md:h-auto md:max-h-none md:min-h-dvh md:overflow-visible">
      <SimpleHeader />
      <main className="relative z-10 flex min-h-0 flex-1 flex-col">
        <ThirdEyeShell initialQuery={initialQuery} />
      </main>
      {belowFold ? <div className="relative z-10 hidden md:block">{belowFold}</div> : null}
      <div className="relative z-10 hidden md:block">
        <SimpleFooter />
      </div>
    </div>
  );
}
