"use client";

import { useState } from "react";
import type { CaseSummary } from "@/lib/cases/advocate-types";
import {
  briefFilename,
  buildLawyerBriefPdf,
  type LawyerBriefInput,
} from "@/lib/cases/lawyer-brief";
import { resolveApiUrl } from "@/lib/site/api-url";

function formatAreaLabel(area: string): string {
  return area.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatCaseSummaryPlainText(summary: CaseSummary): string {
  const nationLabel = summary.category.nation
    ? ` (${formatAreaLabel(summary.category.nation)})`
    : "";
  const lines: string[] = [
    "CASE SUMMARY (PREPARED WITH LEGAL SHAMAN)",
    "=========================================",
    "",
    `Headline: ${summary.headline}`,
    `Area: ${formatAreaLabel(summary.category.area)}${summary.category.subtype ? ` / ${summary.category.subtype}` : ""}${nationLabel}`,
    `Urgency: ${formatAreaLabel(summary.urgency)}`,
    "",
  ];

  if (summary.parties.length) {
    lines.push("Parties:");
    for (const p of summary.parties) {
      lines.push(`- ${p.role}${p.relationship ? ` (${p.relationship})` : ""}`);
    }
    lines.push("");
  }
  if (summary.keyFacts.length) {
    lines.push("Key facts:");
    for (const f of summary.keyFacts) lines.push(`- ${f}`);
    lines.push("");
  }
  if (summary.timeline.length) {
    lines.push("Timeline:");
    for (const t of summary.timeline) {
      lines.push(`- ${t.date ? `${t.date}: ` : ""}${t.event}`);
    }
    lines.push("");
  }
  if (summary.documents.have.length || summary.documents.missing.length) {
    lines.push("Documents:");
    if (summary.documents.have.length) {
      lines.push(`- Have: ${summary.documents.have.join(", ")}`);
    }
    if (summary.documents.missing.length) {
      lines.push(`- Missing / to gather: ${summary.documents.missing.join(", ")}`);
    }
    lines.push("");
  }
  if (summary.deadlines.length) {
    lines.push("Deadlines:");
    for (const d of summary.deadlines) lines.push(`- ${d}`);
    lines.push("");
  }
  if (summary.stepsAlreadyTaken.length) {
    lines.push("Steps already taken:");
    for (const s of summary.stepsAlreadyTaken) lines.push(`- ${s}`);
    lines.push("");
  }
  if (summary.userGoal) {
    lines.push(`Stated goal: ${summary.userGoal}`, "");
  }
  if (summary.unknowns.length) {
    lines.push("Open questions / unknowns:");
    for (const u of summary.unknowns) lines.push(`- ${u}`);
    lines.push("");
  }
  if (summary.suggestedHelp.length) {
    lines.push("Suggested help:");
    for (const h of summary.suggestedHelp) {
      lines.push(`- ${formatAreaLabel(h)}`);
    }
    lines.push("");
  }

  lines.push(
    "Note: Neutral summary prepared for signposting and handoff. Not legal advice.",
  );
  return lines.join("\n");
}

export function CaseSummaryCard({
  summary,
  brief,
}: {
  summary: CaseSummary;
  brief?: LawyerBriefInput | null;
}) {
  const [copied, setCopied] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const plainText = formatCaseSummaryPlainText(summary);

  const effectiveBrief: LawyerBriefInput = {
    ...(brief || {}),
    title: summary.headline || brief?.title || "Case summary",
    summary: plainText,
    matterType: summary.category.area || brief?.matterType || "general",
    generatedAt: brief?.generatedAt || new Date().toISOString(),
  };

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  function handleDownloadPdf() {
    const bytes = buildLawyerBriefPdf(effectiveBrief);
    const ab = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = briefFilename(effectiveBrief.title);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleSendEmail(e: React.FormEvent) {
    e.preventDefault();
    const to = emailTo.trim();
    if (!to) {
      setEmailStatus("Enter your email address.");
      return;
    }
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const res = await fetch(resolveApiUrl("/api/cases/brief-email"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, brief: effectiveBrief }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEmailStatus(
          res.status === 401
            ? "Sign in to email this summary, or use Copy or Download PDF."
            : data.error || "Could not send email right now.",
        );
        return;
      }
      setEmailStatus(`Sent to ${to}.`);
      setEmailTo("");
    } catch {
      setEmailStatus("Network error sending email. Use Copy or Download PDF instead.");
    } finally {
      setSendingEmail(false);
    }
  }

  return (
    <section
      aria-label="Case summary for handoff"
      className="mt-5 rounded-2xl border border-gold/35 bg-background/90 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
            Case summary for handoff
          </p>
          <h3 className="mt-0.5 font-serif text-lg font-semibold text-foreground">
            {summary.headline}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatAreaLabel(summary.category.area)}
            {summary.category.subtype ? ` · ${summary.category.subtype}` : ""}
            {summary.category.nation && summary.category.nation.toLowerCase() !== "unknown"
              ? ` · ${formatAreaLabel(summary.category.nation)}`
              : ""}
            {summary.urgency !== "standard"
              ? ` · ${formatAreaLabel(summary.urgency)}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-8 items-center rounded-lg border border-primary/35 bg-background px-2.5 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:border-primary/40"
          >
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEmailForm((v) => !v);
              setEmailStatus(null);
            }}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:border-primary/40"
          >
            Email to myself
          </button>
        </div>
      </div>

      {showEmailForm ? (
        <form
          onSubmit={handleSendEmail}
          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-background/80 p-2.5"
        >
          <input
            type="email"
            value={emailTo}
            onChange={(e) => setEmailTo(e.target.value)}
            placeholder="you@example.com"
            className="h-8 min-w-[12rem] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={sendingEmail}
            className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {sendingEmail ? "Sending…" : "Send"}
          </button>
          {emailStatus ? (
            <p className="w-full text-xs text-muted-foreground">{emailStatus}</p>
          ) : null}
        </form>
      ) : null}

      <p className="mt-2 text-xs text-muted-foreground">
        Share this neutral summary with Citizens Advice, a mediator, or a solicitor so you do not have to repeat everything.
      </p>

      <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
        {summary.parties.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3">
            <p className="font-semibold text-foreground">Parties</p>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {summary.parties.map((p, i) => (
                <li key={i}>
                  • {p.role}
                  {p.relationship ? ` (${p.relationship})` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.userGoal ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3">
            <p className="font-semibold text-foreground">Stated goal</p>
            <p className="mt-1 text-muted-foreground">{summary.userGoal}</p>
          </div>
        ) : null}

        {summary.keyFacts.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3 sm:col-span-2">
            <p className="font-semibold text-foreground">Key facts</p>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {summary.keyFacts.map((f, i) => (
                <li key={i}>• {f}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.timeline.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3">
            <p className="font-semibold text-foreground">Timeline</p>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {summary.timeline.map((t, i) => (
                <li key={i}>
                  • {t.date ? `${t.date}: ` : ""}
                  {t.event}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.deadlines.length > 0 ? (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
            <p className="font-semibold text-primary">Deadlines</p>
            <ul className="mt-1 space-y-1 text-foreground/85">
              {summary.deadlines.map((d, i) => (
                <li key={i}>• {d}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.documents.have.length > 0 || summary.documents.missing.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3">
            <p className="font-semibold text-foreground">Documents</p>
            {summary.documents.have.length > 0 ? (
              <p className="mt-1 text-muted-foreground">
                <span className="font-medium text-foreground">Have:</span>{" "}
                {summary.documents.have.join(", ")}
              </p>
            ) : null}
            {summary.documents.missing.length > 0 ? (
              <p className="mt-1 text-muted-foreground">
                <span className="font-medium text-foreground">To gather:</span>{" "}
                {summary.documents.missing.join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}

        {summary.stepsAlreadyTaken.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3">
            <p className="font-semibold text-foreground">Steps already taken</p>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {summary.stepsAlreadyTaken.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.unknowns.length > 0 ? (
          <div className="rounded-xl border border-border/50 bg-background/75 p-3 sm:col-span-2">
            <p className="font-semibold text-foreground">Open questions for an adviser</p>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {summary.unknowns.map((u, i) => (
                <li key={i}>• {u}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
