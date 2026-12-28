"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { ChatDisclosure } from "@/components/account/chat-disclosure";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";
import { resolveApiUrl } from "@/lib/site/api-url";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

/**
 * One-step disclosure completion for OAuth sign-ups (and any signed-in user
 * missing privacyConsentAt). Auto-delete stays off unless turned on later.
 */
function AuthConsentInner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { user, loading, openAuth } = useBookmarks();
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      openAuth("login");
      return;
    }
    if (user.privacyConsented) {
      router.replace(next);
    }
  }, [loading, user, openAuth, router, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!accepted) {
      setError("Tick the box to agree to how we store your chats.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(resolveApiUrl("/api/account/consent"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accept: true }),
        credentials: "same-origin",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Could not save your agreement.");
        return;
      }
      router.replace(next);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-3 py-10 sm:px-4 sm:py-16">
        <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">
          One more step
        </h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">
          Before you use Legal Shaman, please confirm how we store your chats and case details.
          Weekly auto delete stays off unless you turn it on later in Account settings.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <ChatDisclosure accepted={accepted} onAcceptedChange={setAccepted} idPrefix="oauth" />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <button
            type="submit"
            disabled={submitting || !user}
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 w-full items-center justify-center rounded-md px-6 text-sm font-medium disabled:opacity-60"
          >
            {submitting ? "Saving…" : "Continue"}
          </button>
        </form>
      </main>
      <Footer />
    </div>
  );
}

export default function AuthConsentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <AuthConsentInner />
    </Suspense>
  );
}
