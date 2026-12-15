"use client";

import { useCallback, useEffect, useState } from "react";

type Item = {
  id: string; subject: string; body: string; aiSummary: string | null; classification: string | null; reviewReasons: string[] | null; createdAt: string;
  managedCase: { id: string; title: string; mode: string; agentPaused: boolean; shortId: string }; caseService: { name: string } | null;
};

export default function AdminCaseManagerReview() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/case-manager/review", { credentials: "include" });
    if (!r.ok) { setErr("Not authorised or unavailable (" + r.status + ")"); return; }
    setItems((await r.json()).items);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function done(messageId: string, resumeAgent: boolean) {
    await fetch("/api/admin/case-manager/review", { method: "POST", headers: { "content-type": "application/json" }, credentials: "include", body: JSON.stringify({ messageId, resumeAgent }) });
    await load();
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="font-serif text-2xl font-bold">Case Manager: review queue</h1>
      {err ? <p className="text-sm">{err}</p> : null}
      {items && items.length === 0 ? <p className="text-sm">Nothing to review.</p> : null}
      {items?.map((m) => (
        <section key={m.id} className="rounded-xl border border-border p-3 text-sm">
          <p className="text-xs text-foreground/60">{new Date(m.createdAt).toLocaleString("en-GB")} · case {m.managedCase.shortId} ({m.managedCase.mode}{m.managedCase.agentPaused ? ", agent paused" : ""}) · from {m.caseService?.name || "unknown sender"}</p>
          <p className="font-medium">{m.subject}</p>
          <p className="text-xs">Flags: {(m.reviewReasons || []).join(", ")} · {m.classification}</p>
          {m.aiSummary ? <p>{m.aiSummary}</p> : null}
          <details><summary className="cursor-pointer text-xs">Original</summary><p className="whitespace-pre-wrap text-xs">{m.body}</p></details>
          <div className="mt-2 flex gap-2">
            <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => void done(m.id, false)}>Mark reviewed</button>
            {m.managedCase.agentPaused ? <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => void done(m.id, true)}>Reviewed and resume agent</button> : null}
          </div>
        </section>
      ))}
    </main>
  );
}
