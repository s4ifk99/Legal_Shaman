"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";
import { CASE_MANAGER_DISPLAY_NAME } from "@/lib/case-manager/config";
import { cn } from "@/lib/utils";
import type { InboxFilter, InboxStatus, InboxThreadDetail, InboxThreadSummary } from "@/lib/messages/inbox";

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "replied", label: "Replied" },
  { id: "awaiting", label: "Awaiting reply" },
];

const STATUS_STYLES: Record<InboxStatus, string> = {
  replied: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
  sent: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200",
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100",
  failed: "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200",
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

function roleLabel(role: InboxThreadDetail["messages"][number]["role"]): string {
  switch (role) {
    case "outbound":
      return "Sent on your behalf";
    case "inbound":
      return "Reply received";
    case "to_you":
      return "To you";
    case "from_you":
      return "From you";
    default:
      return "Update";
  }
}

export type MessagesPreviewMode = "populated" | "empty" | "auth";

type MessagesClientProps = {
  /** Non-production preview fixtures (used by /dev/messages-preview). */
  preview?: {
    mode: MessagesPreviewMode;
    threads: InboxThreadSummary[];
    details: Record<string, InboxThreadDetail>;
  };
};

export function MessagesClient({ preview }: MessagesClientProps = {}) {
  const { user, loading: authLoading, openAuth } = useBookmarks();
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [threads, setThreads] = useState<InboxThreadSummary[] | null>(
    preview ? (preview.mode === "populated" ? preview.threads : []) : null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    preview?.mode === "populated" && preview.threads[0] ? preview.threads[0].id : null,
  );
  const [detail, setDetail] = useState<InboxThreadDetail | null>(
    preview?.mode === "populated" && preview.threads[0]
      ? preview.details[preview.threads[0].id] || null
      : null,
  );
  const [listError, setListError] = useState<"auth" | "load" | null>(
    preview?.mode === "auth" ? "auth" : null,
  );
  const [detailLoading, setDetailLoading] = useState(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const loadThreads = useCallback(async (nextFilter: InboxFilter) => {
    if (preview) return;
    const r = await fetch(`/api/messages?filter=${nextFilter}`, { credentials: "include" });
    if (r.status === 401) {
      setListError("auth");
      setThreads([]);
      return;
    }
    if (!r.ok) {
      setListError("load");
      setThreads([]);
      return;
    }
    const j = (await r.json()) as { threads: InboxThreadSummary[] };
    setListError(null);
    setThreads(j.threads);
  }, [preview]);

  useEffect(() => {
    if (preview) return;
    if (authLoading) return;
    if (!user) {
      setListError("auth");
      setThreads([]);
      return;
    }
    void loadThreads(filter);
  }, [authLoading, user, filter, loadThreads, preview]);

  useEffect(() => {
    if (preview) {
      if (!selectedId) {
        setDetail(null);
        return;
      }
      setDetail(preview.details[selectedId] || null);
      return;
    }
    if (!user || !selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetch(`/api/messages/${encodeURIComponent(selectedId)}`, { credentials: "include" })
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) {
          setListError("auth");
          setDetail(null);
          return;
        }
        if (!r.ok) {
          setDetail(null);
          return;
        }
        const j = (await r.json()) as { thread: InboxThreadDetail };
        setDetail(j.thread);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, selectedId, preview]);

  function openThread(id: string) {
    setSelectedId(id);
    setMobileShowDetail(true);
  }

  function backToList() {
    setMobileShowDetail(false);
  }

  const showAuth = preview ? preview.mode === "auth" : listError === "auth" || !user;
  const showLoading = !preview && (authLoading || threads === null);

  if (showLoading) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-16">
        <p className="text-sm text-muted-foreground">Loading messages…</p>
      </main>
    );
  }

  if (showAuth) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="font-serif text-2xl font-bold text-foreground">Messages</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Sign in to see emails sent to lawyers and services through {CASE_MANAGER_DISPLAY_NAME}, and any replies.
        </p>
        <button
          type="button"
          onClick={() => openAuth("login")}
          className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Sign in
        </button>
        <p className="mt-3 text-xs text-muted-foreground">
          Or open the{" "}
          <Link href="/login?next=/messages" className="underline">
            sign in page
          </Link>
          .
        </p>
      </main>
    );
  }

  const visibleThreads =
    preview?.mode === "populated"
      ? preview.threads.filter((t) => {
          if (filter === "all") return true;
          if (filter === "replied") return t.status === "replied";
          return t.status === "sent" || t.status === "pending";
        })
      : threads || [];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 py-4 sm:px-4 sm:py-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">Messages</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track outreach sent for you via {CASE_MANAGER_DISPLAY_NAME} and replies from lawyers and services.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/case-manager" className="underline underline-offset-2">
            Your cases
          </Link>
          <span className="text-muted-foreground" aria-hidden>
            ·
          </span>
          <Link href="/account" className="underline underline-offset-2">
            Account
          </Link>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Filter messages">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium transition",
              filter === f.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/70 bg-background/60 text-foreground/80 hover:border-primary/40",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {listError === "load" ? (
        <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm" role="alert">
          Could not load messages. Refresh and try again.
        </p>
      ) : null}

      {visibleThreads.length === 0 && listError !== "load" ? (
        <EmptyInbox />
      ) : (
        <div className="flex min-h-[28rem] flex-1 overflow-hidden rounded-2xl border border-border/80 bg-background/70 shadow-sm md:min-h-[32rem]">
          <aside
            className={cn(
              "w-full border-border/70 md:w-[22rem] md:shrink-0 md:border-r lg:w-[26rem]",
              mobileShowDetail ? "hidden md:flex md:flex-col" : "flex flex-col",
            )}
            aria-label="Message list"
          >
            <ul className="flex-1 overflow-y-auto">
              {visibleThreads.map((t) => {
                const active = t.id === selectedId;
                return (
                  <li key={t.id} className="border-b border-border/50 last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openThread(t.id)}
                      className={cn(
                        "flex w-full flex-col gap-1 px-4 py-3 text-left transition",
                        active ? "bg-primary/10" : "hover:bg-muted/50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate font-medium text-foreground">{t.counterpartName}</span>
                        <time className="shrink-0 text-[11px] text-muted-foreground" dateTime={t.lastAt}>
                          {formatWhen(t.lastAt)}
                        </time>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={t.status} label={t.statusLabel} />
                        <span className="truncate text-xs text-muted-foreground">
                          {t.caseTitle} · {t.caseShortId}
                        </span>
                      </div>
                      <p className="truncate text-sm text-foreground/90">{t.subject}</p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{t.preview}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section
            className={cn(
              "min-w-0 flex-1 flex-col",
              mobileShowDetail ? "flex" : "hidden md:flex",
            )}
            aria-label="Conversation"
          >
            {!selectedId ? (
              <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
                Select a conversation to read the full email thread.
              </div>
            ) : detailLoading && !detail ? (
              <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Loading…</div>
            ) : !detail ? (
              <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
                This conversation could not be loaded.
              </div>
            ) : (
              <>
                <header className="border-b border-border/70 px-4 py-3">
                  <button
                    type="button"
                    className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-primary md:hidden"
                    onClick={backToList}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    Back to inbox
                  </button>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-foreground">{detail.counterpartName}</h2>
                      {detail.counterpartEmail ? (
                        <p className="truncate text-xs text-muted-foreground">{detail.counterpartEmail}</p>
                      ) : null}
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Case: {detail.caseTitle} ({detail.caseShortId})
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={detail.status} label={detail.statusLabel} />
                      <Link href={detail.caseHref} className="text-xs underline underline-offset-2">
                        Open case
                      </Link>
                    </div>
                  </div>
                  <p className="mt-2 text-sm font-medium text-foreground">{detail.subject}</p>
                </header>
                <ol className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                  {detail.messages.map((m) => (
                    <li
                      key={m.id}
                      className={cn(
                        "rounded-xl border px-3 py-3 text-sm",
                        m.role === "inbound" || m.role === "to_you"
                          ? "border-border/80 bg-muted/40"
                          : "border-border/60 bg-background",
                      )}
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          {roleLabel(m.role)}
                          {m.status === "failed" || m.status === "blocked" ? " · failed" : ""}
                          {m.status === "draft" || m.status === "held" ? " · not sent yet" : ""}
                        </span>
                        <time dateTime={m.sentAt || m.createdAt}>
                          {formatWhen(m.sentAt || m.createdAt)}
                        </time>
                      </div>
                      {(m.fromAddress || m.toAddress) && (
                        <p className="mb-2 text-[11px] text-muted-foreground">
                          {m.fromAddress ? <>From {m.fromAddress}</> : null}
                          {m.fromAddress && m.toAddress ? " · " : null}
                          {m.toAddress ? <>To {m.toAddress}</> : null}
                        </p>
                      )}
                      <p className="mb-2 font-medium">{m.subject}</p>
                      {m.aiSummary ? <p className="mb-2 text-xs text-foreground/80">{m.aiSummary}</p> : null}
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground/90">
                        {m.body}
                      </pre>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status, label }: { status: InboxStatus; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        STATUS_STYLES[status],
      )}
    >
      {label}
    </span>
  );
}

function EmptyInbox() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-background/50 px-6 py-16 text-center">
      <h2 className="font-serif text-xl font-semibold text-foreground">No messages yet</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        When {CASE_MANAGER_DISPLAY_NAME} emails a lawyer, firm, or free service on your behalf, and when they reply, those threads will appear here.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
        <Link
          href="/case-manager"
          className="inline-flex h-9 items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Open {CASE_MANAGER_DISPLAY_NAME}
        </Link>
        <Link href="/case-manager/upgrade" className="inline-flex h-9 items-center rounded-xl border border-border px-4 font-medium hover:border-primary/40">
          Get started
        </Link>
      </div>
    </div>
  );
}
