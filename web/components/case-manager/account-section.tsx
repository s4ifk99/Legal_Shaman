"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Status = { visible?: boolean; signedIn: boolean; active: boolean; status: string | null; cancelAtPeriodEnd: boolean; hasCustomer: boolean; cases: { id: string }[] };

/** Account page entry point for Case Manager (£9.49/month). */
export function CaseManagerAccountSection() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    fetch("/api/case-manager/status", { credentials: "include" }).then((r) => r.json()).then(setS).catch(() => setS(null));
  }, []);

  if (!s || !s.visible) return null;
  return (
    <section className="rounded-2xl border border-border/70 bg-background/80 p-5 shadow-sm">
      <h2 className="mb-2 font-semibold">Case Manager</h2>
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
        <p>Want us to contact services for you? Case Manager, £9.49/month, cancel anytime.</p>
        <Link href="/case-manager/upgrade" className="mt-2 inline-block underline">See Case Manager</Link>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <p>Case Manager is active (£9.49/month){s.cancelAtPeriodEnd ? ", and will cancel at the end of the current period" : ""}.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/case-manager" className="underline">Your cases ({s.cases.length})</Link>
        {s.hasCustomer ? <button type="button" className="underline" onClick={() => void portal()}>Manage or cancel subscription</button> : null}
      </div>
      {msg ? <p role="status">{msg}</p> : null}
    </div>
  );
}
