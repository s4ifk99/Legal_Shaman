"use client";

import type { CaseFacts } from "@/lib/cases/advocate-types";

type Props = {
  facts: CaseFacts;
  onFactEdit?: (key: keyof CaseFacts, value: string | string[] | undefined) => void;
};

export function CaseFactsPanel({ facts, onFactEdit }: Props) {
  const hasAnyFacts = Object.values(facts).some(
    (v) => v && (Array.isArray(v) ? v.length > 0 : Boolean(v))
  );

  if (!hasAnyFacts) {
    return null;
  }

  return (
    <div className="mb-1 rounded-2xl border border-primary/30 bg-background/95 p-4 shadow-sm backdrop-blur-sm">
      <h3 className="mb-3 font-semibold text-foreground">What I've noted so far</h3>
      <div className="space-y-2.5 text-sm">
        {facts.goal && (
          <FactRow label="Your goal" value={facts.goal} />
        )}
        {facts.matterType && (
          <FactRow label="Matter type" value={facts.matterType} />
        )}
        {facts.location && (
          <FactRow label="Location" value={facts.location} />
        )}
        {facts.amounts && facts.amounts.length > 0 && (
          <FactRow label="Amounts" value={facts.amounts.join(", ")} />
        )}
        {facts.dates && facts.dates.length > 0 && (
          <FactRow label="Dates" value={facts.dates.join(", ")} />
        )}
        {facts.parties && facts.parties.length > 0 && (
          <FactRow label="Parties" value={facts.parties.join(", ")} />
        )}
        {facts.tenancyType && (
          <FactRow label="Tenancy type" value={facts.tenancyType} />
        )}
        {facts.employmentType && (
          <FactRow label="Employment type" value={facts.employmentType} />
        )}
        {facts.documentsHeld && facts.documentsHeld.length > 0 && (
          <FactRow label="Documents" value={facts.documentsHeld.join(", ")} />
        )}
        {facts.deadlines && facts.deadlines.length > 0 && (
          <FactRow label="Deadlines" value={facts.deadlines.join(", ")} isUrgent />
        )}
        {facts.stage && (
          <FactRow label="Stage" value={facts.stage} />
        )}
        {facts.missing && facts.missing.length > 0 && (
          <FactRow label="Still missing" value={facts.missing.join(", ")} isMissing />
        )}
      </div>
      {onFactEdit && (
        <p className="mt-3 text-xs text-muted-foreground">
          Spot something wrong? Let me know in your next message.
        </p>
      )}
    </div>
  );
}

function FactRow({ label, value, isUrgent, isMissing }: { label: string; value: string; isUrgent?: boolean; isMissing?: boolean }) {
  return (
    <div className="flex gap-2">
      <span className="shrink-0 font-medium text-foreground/80">{label}:</span>
      <span
        className={`flex-1 ${
          isUrgent
            ? "font-semibold text-primary"
            : isMissing
              ? "italic text-muted-foreground"
              : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
