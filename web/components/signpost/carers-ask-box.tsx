"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type CarersAskBoxProps = {
  location: string;
  regionHint?: string | null;
};

/**
 * Free-only carers Q&A for the embed. Calls /api/carers/ask (no account,
 * no Case Manager / Stripe / firm leads). Replies in the user's language when
 * an LLM key is configured on the server.
 */
export function CarersAskBox({ location, regionHint }: CarersAskBoxProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const q = question.trim();
    if (q.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await fetch("/api/carers/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: q,
          location: location.trim() || undefined,
          region: regionHint || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        answer?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(
          data.message ||
            (data.error === "rate_limited"
              ? "Too many questions from this network. Please wait and try again."
              : data.error === "llm_not_configured"
                ? "Q&A is not available on this server yet (no model key configured)."
                : "Could not answer just now. Try Carers UK on 0808 808 7777."),
        );
        return;
      }
      setAnswer(data.answer?.trim() || "No answer returned.");
    } catch {
      setError("Network error. Try again, or call Carers UK on 0808 808 7777.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-2 border-b border-gold/20 px-4 py-3 md:px-5" aria-label="Ask a carers question">
      <h2 className="text-sm font-semibold text-foreground">Ask a free carers question</h2>
      <p className="text-xs text-muted-foreground">
        Signposting only. Write in any language; service names and phone numbers stay as listed. No
        paid Case Manager, firm leads or Stripe upsells.
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. ¿Puedo pedir Carer's Allowance?"
          className="h-10 flex-1 border-gold/30 bg-background"
          aria-label="Carers question"
          maxLength={2000}
          disabled={loading}
        />
        <Button type="submit" disabled={loading || question.trim().length < 2} className="h-10">
          {loading ? "Thinking…" : "Ask"}
        </Button>
      </form>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {answer ? (
        <div className="rounded-lg border border-gold/20 bg-muted/30 px-3 py-2 text-sm leading-relaxed text-foreground whitespace-pre-wrap">
          {answer}
        </div>
      ) : null}
    </section>
  );
}
