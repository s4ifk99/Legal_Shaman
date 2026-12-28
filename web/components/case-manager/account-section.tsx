"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CASE_MANAGER_BLURB,
  CASE_MANAGER_DISPLAY_NAME,
  CASE_MANAGER_PRICE_LABEL,
} from "@/lib/case-manager/config";

type Status = { visible?: boolean; signedIn: boolean; active: boolean; status: string | null; cancelAtPeriodEnd: boolean; hasCustomer: boolean; cases: { id: string }[] };

/** Account page entry point for SIA / Case Manager billing. */
export function CaseManagerAccountSection() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    fetch("/api/case-manager/status", { credentials: "include" }).then((r) => r.json()).then(setS).catch(() => setS(null));
  }, []);

  if (!s || !s.visible) return null;
  return (
    <section className="rounded-2xl border border-border/70 bg-background/80 p-5 shadow-sm">
      <h2 className="mb-2 font-semibold">{CASE_MANAGER_DISPLAY_NAME}</h2>
      <CaseManagerAccountBody s={s} />
    </section>
  );
}

function CaseManagerAccountBody({ s }: { s: Status }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function portal() {
    const r = await fetch("/api/case-manager/portal", { method: "POST", credentials: "include" });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.url) window.location.href = j.url;
    else setMsg("Couldn't open subscription management.");
  }

  if (!s.active) {
    return (
      <div className="text-sm">
        <p>{CASE_MANAGER_BLURB}</p>
        <p className="mt-1">
          {CASE_MANAGER_PRICE_LABEL}, cancel anytime.
        </p>
        <Link href="/case-manager/upgrade" className="mt-2 inline-block underline">
          Learn about {CASE_MANAGER_DISPLAY_NAME}
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <p>
        {CASE_MANAGER_DISPLAY_NAME} is active ({CASE_MANAGER_PRICE_LABEL})
        {s.cancelAtPeriodEnd ? ", and will cancel at the end of the current period" : ""}.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/case-manager" className="underline">Your cases ({s.cases.length})</Link>
        <Link href="/messages" className="underline">Messages inbox</Link>
        {s.hasCustomer ? <button type="button" className="underline" onClick={() => void portal()}>Manage or cancel subscription</button> : null}
      </div>
      {msg ? <p role="status">{msg}</p> : null}
    </div>
  );
}
