"use client";

import { useEffect } from "react";
import { SimpleHeader } from "@/components/v3/simple-header";
import { ThirdEyeShell } from "@/components/v3/third-eye-shell";
import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";

/** V3 Ask the Shaman agent shell: full-viewport chat with previous chats. */
export function AskTheShamanV3({
  initialQuery = "",
}: {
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
    <div className="relative flex h-dvh max-h-dvh flex-col overflow-hidden bg-transparent">
      <SimpleHeader />
      <main className="relative z-10 flex min-h-0 flex-1 flex-col">
        <ThirdEyeShell initialQuery={initialQuery} />
      </main>
    </div>
  );
}
