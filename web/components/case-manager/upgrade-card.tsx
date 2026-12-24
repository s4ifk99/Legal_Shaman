"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CASE_MANAGER_BLURB,
  CASE_MANAGER_DISPLAY_NAME,
  CASE_MANAGER_PRICE_LABEL,
} from "@/lib/case-manager/config";

type Status = { visible?: boolean; signedIn: boolean; active: boolean; cases?: { id: string; chatId?: string | null }[] };

/** Upgrade entry point shown after matched services. */
export function CaseManagerUpgradeCard({ chatId, compact }: { chatId?: string | null; compact?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    fetch("/api/case-manager/status", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setStatus(j))
      .catch(() => setStatus(null));
  }, []);

  if (!status?.visible) return null;
  const href = status?.active
    ? "/case-manager" + (chatId ? "?chatId=" + encodeURIComponent(chatId) : "")
    : "/case-manager/upgrade" + (chatId ? "?chatId=" + encodeURIComponent(chatId) : "");

  return (
    <section className={"mt-5 rounded-2xl border border-gold/30 bg-background/70 p-4 " + (compact ? "text-sm" : "")} aria-label={CASE_MANAGER_DISPLAY_NAME}>
      <h3 className="font-semibold">{CASE_MANAGER_DISPLAY_NAME}</h3>
      <p className="mt-1 text-sm text-foreground/75">{CASE_MANAGER_BLURB}</p>
      <p className="mt-1 text-sm text-foreground/75">{CASE_MANAGER_PRICE_LABEL}, cancel anytime.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={href} className="inline-flex h-9 items-center rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
          {status?.active ? "Open " + CASE_MANAGER_DISPLAY_NAME : "Learn about " + CASE_MANAGER_DISPLAY_NAME}
        </Link>
        {status?.active ? (
          <Link href="/case-manager" className="inline-flex h-9 items-center rounded-xl border border-primary/40 px-3.5 text-xs font-semibold text-primary">
            Your cases
          </Link>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-foreground/60">Legal Shaman is not a law firm and does not give legal advice.</p>
    </section>
  );
}
