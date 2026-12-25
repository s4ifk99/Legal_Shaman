"use client";

import Link from "next/link";
import { CaseManagerAccountSection } from "@/components/case-manager/account-section";
import { useCallback, useEffect, useState } from "react";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";
import { resolveApiUrl } from "@/lib/site/api-url";
import { clearFlowResume } from "@/lib/cases/flow-resume";
import { CHAT_DISCLOSURE } from "@/lib/privacy/chat-disclosure";

type ChatRow = { id: string; title: string; area: string | null; messageCount: number; updatedAt: string };

const card = "rounded-2xl border border-border/70 bg-background/80 p-5 shadow-sm";
const btn = "rounded-xl border border-border px-3 py-1.5 text-sm font-medium hover:border-primary/40";
const danger = "rounded-xl border border-destructive/50 px-3 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/10";

export function AccountSettingsClient() {
  const { user, loading, openAuth, signOut } = useBookmarks();
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [autoDelete, setAutoDelete] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const load = useCallback(async () => {
    const [c, s] = await Promise.all([
      fetch(resolveApiUrl("/api/chats")).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(resolveApiUrl("/api/account/settings")).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    setChats((c?.chats as ChatRow[]) ?? []);
    setAutoDelete(Boolean(s?.autoDeleteWeekly));
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (loading) return <main className="mx-auto max-w-2xl px-3 py-5 text-sm sm:p-6">Loading…</main>;
  if (!user) {
    return (
      <main className="mx-auto max-w-2xl space-y-3 px-3 py-5 sm:p-6">
        <h1 className="font-serif text-2xl font-bold">Account settings</h1>
        <p className="text-sm">Sign in to manage your chats and data.</p>
        <button type="button" className={btn} onClick={() => openAuth("login")}>
          Sign in
        </button>
      </main>
    );
  }

  async function deleteChat(id: string) {
    if (!window.confirm("Delete this chat permanently?")) return;
    const r = await fetch(resolveApiUrl("/api/chats/" + encodeURIComponent(id)), { method: "DELETE" });
    setMsg(r.ok ? "Chat deleted." : "Couldn't delete that chat.");
    clearFlowResume();
    void load();
  }

  async function deleteAll() {
    if (!window.confirm("Delete ALL your chats and saved cases permanently? Your account stays.")) return;
    const r = await fetch(resolveApiUrl("/api/account/history"), { method: "DELETE" });
    setMsg(r.ok ? "All your history has been deleted." : "Couldn't delete your history.");
    clearFlowResume();
    void load();
  }

  async function toggleAutoDelete(on: boolean) {
    setAutoDelete(on);
    const r = await fetch(resolveApiUrl("/api/account/settings"), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ autoDeleteWeekly: on }),
    });
    if (!r.ok) {
      setAutoDelete(!on);
      setMsg("Couldn't save that setting.");
    } else {
      setMsg(on ? "Your chat history will be deleted at the end of each week." : "Your chat history will be kept.");
    }
  }

  async function requestDeletion() {
    const r = await fetch(resolveApiUrl("/api/account/deletion-request"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ details }),
    });
    setMsg(r.ok ? "Request received. We'll handle it and confirm by email." : "Couldn't send your request.");
    if (r.ok) setDetails("");
  }

  async function deleteAccount() {
    if (confirmText !== "DELETE") {
      setMsg("Type DELETE to confirm.");
      return;
    }
    const r = await fetch(resolveApiUrl("/api/account"), {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    if (r.ok) {
      clearFlowResume();
      await signOut().catch(() => undefined);
      window.location.href = "/";
    } else {
      setMsg("Couldn't delete your account.");
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-3 py-5 sm:p-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">Account settings</h1>
        <p className="text-sm text-foreground/70">Signed in as {user.email}</p>
      </div>
      {msg ? <p className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">{msg}</p> : null}

      <CaseManagerAccountSection />

      <section className={card}>
        <h2 className="mb-2 font-semibold">Your chats</h2>
        {chats === null ? (
          <p className="text-sm">Loading…</p>
        ) : chats.length === 0 ? (
          <p className="text-sm text-foreground/70">No saved chats.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {chats.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-2 py-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.title}</span>
                  <span className="text-xs text-foreground/60">
                    {(c.area || "unclassified") + " · " + c.messageCount + " messages · " + new Date(c.updatedAt).toLocaleString("en-GB")}
                  </span>
                </span>
                <button
                  type="button"
                  className={`${danger} w-full shrink-0 sm:w-auto`}
                  onClick={() => void deleteChat(c.id)}
                >
                  Delete this chat
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-foreground/60">
          Open any previous chat from the list on{" "}
          <Link href="/ask-the-shaman" className="underline">
            Ask the Shaman
          </Link>
          .
        </p>
      </section>

      <section className={card}>
        <h2 className="mb-2 font-semibold">History</h2>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-primary"
            checked={autoDelete}
            onChange={(e) => void toggleAutoDelete(e.target.checked)}
          />
          <span>
            Automatically delete my chat history at the end of each week
            <span className="block text-xs text-foreground/60">Off by default. If you leave this unticked, your history is kept until you delete it.</span>
          </span>
        </label>
        <div className="mt-3">
          <button type="button" className={danger} onClick={() => void deleteAll()}>
            Delete all my history
          </button>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-2 font-semibold">Ask us to delete my data</h2>
        <p className="mb-2 text-sm text-foreground/70">Tell us what you&apos;d like deleted and we&apos;ll take care of it and confirm by email.</p>
        <textarea
          className="w-full rounded-lg border border-border bg-background p-2 text-sm"
          rows={3}
          maxLength={4000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Optional: anything we should know"
        />
        <button type="button" className={btn + " mt-2"} onClick={() => void requestDeletion()}>
          Send request
        </button>
      </section>

      <section className={card}>
        <h2 className="mb-2 font-semibold text-destructive">Delete my account</h2>
        <p className="mb-2 text-sm text-foreground/70">This permanently deletes your account, chats, saved cases and bookmarks. Type DELETE to confirm.</p>
        <div className="flex gap-2">
          <input
            className="rounded-lg border border-border bg-background px-2 py-1 text-sm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            aria-label="Type DELETE to confirm"
          />
          <button type="button" className={danger} onClick={() => void deleteAccount()}>
            Delete my account
          </button>
        </div>
      </section>

      <p className="text-xs text-foreground/60">
        {CHAT_DISCLOSURE.why} <Link href="/privacy#chats" className="underline">Privacy policy</Link>
      </p>
    </main>
  );
}
