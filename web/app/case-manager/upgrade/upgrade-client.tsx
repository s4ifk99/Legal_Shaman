"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { CASE_MANAGER_DISPLAY_NAME, CASE_MANAGER_DISPLAY_NAME_FULL } from "@/lib/case-manager/config";

export function UpgradeClient() {
  const params = useSearchParams();
  const chatId = params.get("chatId");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(params.get("checkout") === "cancelled" ? "Checkout was cancelled. You have not been charged." : null);

  async function start() {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/case-manager/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ chatId, immediateStart: agree }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.status === 401) {
      window.location.href = "/login?next=" + encodeURIComponent("/case-manager/upgrade" + (chatId ? "?chatId=" + chatId : ""));
      return;
    }
    if (r?.ok && j.url) {
      window.location.href = j.url;
      return;
    }
    setBusy(false);
    setErr(
      j.error === "already_subscribed"
        ? "You already subscribe to " + CASE_MANAGER_DISPLAY_NAME + "."
        : j.error === "billing_not_configured"
          ? "Payments aren't available yet. Please try again later."
          : "Couldn't start checkout. Please try again.",
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="font-serif text-2xl font-bold">{CASE_MANAGER_DISPLAY_NAME_FULL}</h1>
      <p className="text-base text-foreground/80">
        Do I have a case? {CASE_MANAGER_DISPLAY_NAME} enquires with services on your behalf and brings their answers back to you.
      </p>
      <p className="text-lg">£9.49 a month. Cancel anytime.</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>We suggest services for your case: free advice first, then legal aid or mediators, then solicitors.</li>
        <li>You approve the list and sign a short letter of authority.</li>
        <li>We email them from your own case inbox and pass every reply back to you.</li>
        <li>
          <strong>Approval</strong>: you approve each email before it is sent. <strong>Self Driving (Personal Agent)</strong>: your
          agent sends within limits you agree, and copies you on everything.
        </li>
      </ul>
      <p className="text-sm text-foreground/70">
        You pay us directly. We never take fees from solicitors or services for referring you. Legal Shaman is not a law firm and
        does not give legal advice.
      </p>
      <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          I want {CASE_MANAGER_DISPLAY_NAME} to start straight away. I understand I have 14 days to cancel and get a refund, and that I lose the
          right to cancel once the service has been fully performed.
        </span>
      </label>
      {err ? <p className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">{err}</p> : null}
      <button
        type="button"
        disabled={!agree || busy}
        onClick={() => void start()}
        className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy ? "Opening checkout…" : "Continue to secure payment"}
      </button>
    </main>
  );
}
