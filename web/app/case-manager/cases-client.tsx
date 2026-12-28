"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CASE_MANAGER_DISPLAY_NAME, CASE_MANAGER_PRICE_LABEL } from "@/lib/case-manager/config";

type CaseRow = { id: string; title: string; status: string; mode: string; updatedAt: string };
type Status = { signedIn: boolean; active: boolean; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null; hasCustomer: boolean; cases: CaseRow[] };
type Chat = { id: string; title: string; area: string | null };

export function CasesClient() {
  const params = useSearchParams();
  const chatId = params.get("chatId");
  const [status, setStatus] = useState<Status | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [msg, setMsg] = useState<string | null>(
    params.get("checkout") === "success"
      ? "Thanks, your subscription is being set up. If " + CASE_MANAGER_DISPLAY_NAME + " is not ready yet, refresh in a minute."
      : null,
  );

  useEffect(() => {
    fetch("/api/case-manager/status", { credentials: "include" }).then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
    fetch("/api/chats", { credentials: "include" }).then((r) => (r.ok ? r.json() : { chats: [] })).then((j) => setChats(j.chats || [])).catch(() => undefined);
  }, []);

  async function startCase(id: string) {
    const r = await fetch("/api/case-manager/cases", { method: "POST", headers: { "content-type": "application/json" }, credentials: "include", body: JSON.stringify({ chatId: id }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) window.location.href = "/case-manager/" + j.caseId;
    else setMsg(j.error === "subscription_required" ? "You need an active " + CASE_MANAGER_DISPLAY_NAME + " subscription to start a case." : "Couldn't start a case from that chat.");
  }

  async function portal() {
    const r = await fetch("/api/case-manager/portal", { method: "POST", credentials: "include" });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.url) window.location.href = j.url;
    else setMsg("Couldn't open subscription management.");
  }

  useEffect(() => {
    if (chatId && status?.active) void startCase(chatId);
  }, [chatId, status?.active]);

  if (!status) return <main className="p-6">Loading…</main>;
  if (!status.signedIn) return <main className="p-6">Please <Link className="underline" href="/login?next=/case-manager">sign in</Link>.</main>;

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="font-serif text-2xl font-bold">{CASE_MANAGER_DISPLAY_NAME}</h1>
      <p className="text-sm text-foreground/70">
        Track emails sent to lawyers and services in your{" "}
        <Link href="/messages" className="underline">
          messages inbox
        </Link>
        .
      </p>
      {msg ? <p className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">{msg}</p> : null}
      {!status.active ? (
        <p className="text-sm">
          You need an active {CASE_MANAGER_DISPLAY_NAME} subscription to start a case.{" "}
          <Link className="underline" href="/case-manager/upgrade">
            Learn about {CASE_MANAGER_DISPLAY_NAME} ({CASE_MANAGER_PRICE_LABEL})
          </Link>
          .
        </p>
      ) : (
        <>
          <section className="rounded-2xl border border-border p-4">
            <h2 className="mb-2 font-semibold">Your cases</h2>
            {status.cases.length === 0 ? <p className="text-sm text-foreground/70">No cases yet. Start one from a chat below.</p> : (
              <ul className="divide-y divide-border/60">
                {status.cases.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={"/case-manager/" + c.id} className="font-medium underline">{c.title}</Link>
                    <span className="text-xs text-foreground/60">{c.status} · {c.mode === "self_driving" ? "Self Driving" : "Approval"}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-2xl border border-border p-4">
            <h2 className="mb-2 font-semibold">Start from a chat</h2>
            <ul className="divide-y divide-border/60">
              {chats.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="truncate">{c.title}</span>
                  <button type="button" className="rounded-lg border border-primary/40 px-3 py-1 text-xs font-semibold text-primary" onClick={() => void startCase(c.id)}>
                    Use this chat
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl border border-border p-4 text-sm">
            <h2 className="mb-2 font-semibold">Subscription</h2>
            <p>
              {CASE_MANAGER_PRICE_LABEL}
              {status.cancelAtPeriodEnd ? " · cancels at the end of the current period" : ""}.
            </p>
            {status.hasCustomer ? (
              <button type="button" onClick={() => void portal()} className="mt-2 rounded-lg border border-border px-3 py-1 text-xs font-semibold">
                Manage or cancel subscription
              </button>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}
