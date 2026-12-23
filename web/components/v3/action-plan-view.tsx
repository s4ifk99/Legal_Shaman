"use client";

import { useState } from "react";
import type {
  ActionPlan,
  ActionPlanFinancingMap,
  ActionPlanFreeService,
  ActionPlanLegalAidMap,
  ActionPlanSolicitor,
  ActionPlanUcMap,
} from "@/lib/cases/types";
import type { DisputeKind } from "@/lib/cases/dispute-context";
import { getProcessGuide } from "@/lib/cases/process-guides";
import {
  briefFilename,
  buildLawyerBriefPdf,
  type LawyerBriefInput,
} from "@/lib/cases/lawyer-brief";
import {
  buildCostRequestEmail,
  COST_REQUEST_BCC,
  serviceLabelForKind,
  sraRequiresPublishedPrices,
} from "@/lib/cases/solicitor-costs";
import { detectLegalAidAreas } from "@/lib/solicitors/legal-aid-area";
import type { DirectAccessHit } from "@/lib/direct-access/types";
import { resolveApiUrl } from "@/lib/site/api-url";
import Link from "next/link";
import { NationNotice } from "@/components/v3/nation-notice";
import { CaseSummaryCard } from "@/components/v3/case-summary-card";
import { CaseManagerUpgradeCard } from "@/components/case-manager/upgrade-card";
import { hashChecklistItem, shouldShowCaseSummary } from "@/lib/cases/advisor-rules";
import {
  directoriesCoverNation,
  filterByNation,
  normalizeNation,
  orderForNation,
  type Nation,
} from "@/lib/cases/nation";

function ucLikelihoodLabel(v: ActionPlanUcMap["entitlementLikelihood"]) {
  switch (v) {
    case "likely":
      return "Likely";
    case "possible":
      return "Possible";
    case "unlikely":
      return "Unlikely";
    default:
      return "Unsure";
  }
}

function UcMapSection({ map }: { map: ActionPlanUcMap }) {
  return (
    <section className="mt-8 border-t border-gold/20 pt-6">
      <h3 className="font-serif text-xl font-semibold text-foreground">
        Universal Credit — your rights & options
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{map.headline}</p>
      <p className="mt-2 text-xs font-medium text-primary">
        Stage focus: {map.stage.replaceAll("_", " ")}
      </p>

      {map.lawTopics?.length ? (
        <>
          <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">
            What the law says (plain English)
          </h4>
          <ul className="mt-3 space-y-3">
            {map.lawTopics.map((t) => (
              <li
                key={t.id}
                className="rounded-2xl border border-gold/25 bg-background/80 px-4 py-3"
              >
                <p className="font-medium text-foreground">{t.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {t.rightInPlainEnglish}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-foreground/85">
                  {t.whatItMeansForYou}
                </p>
                {t.sourceUrl ? (
                  <a
                    href={t.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
                  >
                    {t.sourceLabel || "Source"}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">
        Entitlement & challenge triage
      </h4>
      <div className="mt-3 space-y-3">
        <div className="rounded-2xl border border-border/50 bg-background/70 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            Entitlement — {ucLikelihoodLabel(map.entitlementLikelihood)}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {map.entitlementSummary}
          </p>
        </div>
        <div className="rounded-2xl border border-border/50 bg-background/70 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            Challenge / appeal — {ucLikelihoodLabel(map.appealLikelihood)}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {map.appealSummary}
          </p>
        </div>
      </div>

      <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">Process doors</h4>
      <ul className="mt-3 space-y-3">
        {map.processDoors.map((d) => (
          <li
            key={d.id}
            className="rounded-2xl border border-gold/25 bg-background/80 px-4 py-3"
          >
            <p className="font-medium text-foreground">{d.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{d.summary}</p>
            {d.deadlineHint ? (
              <p className="mt-1 text-xs font-medium text-primary">Deadline: {d.deadlineHint}</p>
            ) : null}
            {d.url ? (
              <a
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
              >
                Source
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">Evidence to gather</h4>
      <ul className="mt-3 space-y-2">
        {map.evidenceTips.map((tip, i) => (
          <li key={i} className="flex gap-2.5 text-sm text-foreground/85">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden />
            <span>{tip}</span>
          </li>
        ))}
      </ul>

      <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">Who can help</h4>
      <ul className="mt-3 space-y-3">
        {map.helpDoors.map((h) => (
          <li
            key={h.id}
            className="rounded-2xl border border-border/50 bg-background/70 px-4 py-3"
          >
            <p className="font-medium text-foreground">{h.name}</p>
            <p className="mt-1 text-sm text-muted-foreground">{h.blurb}</p>
            {h.url ? (
              <a
                href={h.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
              >
                Open site
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{map.legalAidNote}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{map.financingNote}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{map.honestNote}</p>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-primary">
        {map.eligibilityUrl ? (
          <a
            href={map.eligibilityUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            UC eligibility (GOV.UK)
          </a>
        ) : null}
        <a
          href={map.checkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Challenge a decision (GOV.UK)
        </a>
        <a
          href={map.appealUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Appeal a benefit decision
        </a>
      </div>
    </section>
  );
}

function scopeBandLabel(band: ActionPlanLegalAidMap["scopeBand"]) {
  switch (band) {
    case "often":
      return "Often relevant";
    case "sometimes":
      return "Sometimes relevant";
    case "rare":
      return "Rare";
    case "rarely_or_never":
      return "Rarely / not usually";
    default:
      return band;
  }
}

function LegalAidMapSection({ map }: { map: ActionPlanLegalAidMap }) {
  return (
    <section className="mt-8 border-t border-gold/20 pt-6">
      <h3 className="font-serif text-xl font-semibold text-foreground">
        Legal aid map for this claim
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{map.headline}</p>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
          Scope: {scopeBandLabel(map.scopeBand)}
        </span>
        {map.likelihood ? (
          <span className="rounded-full bg-secondary/50 px-2.5 py-1 font-medium text-foreground">
            Screen: {map.likelihood}
          </span>
        ) : null}
      </div>

      <ul className="mt-4 space-y-3">
        {map.doors.map((d) => (
          <li
            key={d.id}
            className="rounded-2xl border border-gold/25 bg-background/80 px-4 py-3"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-medium text-foreground">{d.title}</p>
              <span className="text-xs font-medium text-primary">
                {scopeBandLabel(d.band)}
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{d.summary}</p>
            {d.examples?.length ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Examples: {d.examples.join(" · ")}
              </p>
            ) : null}
            {d.url ? (
              <a
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
              >
                Source
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">Means rules (triage)</h4>
      <ul className="mt-3 space-y-2">
        {map.meansRules.map((r) => (
          <li key={r.id} className="text-sm leading-relaxed text-foreground/85">
            <span className="font-medium">{r.title}.</span> {r.summary}
          </li>
        ))}
      </ul>

      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{map.meritsNote}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{map.outOfScopeNote}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{map.honestNote}</p>

      <ul className="mt-4 list-none space-y-2">
        {map.nextSteps.map((s, i) => (
          <li key={i} className="flex gap-2.5 text-sm text-foreground/85">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden />
            <span>{s}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-primary">
        <a
          href={map.checkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Check legal aid (GOV.UK)
        </a>
        <a
          href={map.findProviderUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Find a legal-aid provider
        </a>
      </div>
    </section>
  );
}

function likelihoodLabel(l?: ActionPlanFinancingMap["options"][number]["likelihood"]) {
  switch (l) {
    case "often":
      return "Often fits";
    case "sometimes":
      return "Sometimes";
    case "rare":
      return "Rare";
    case "unlikely":
      return "Unlikely";
    default:
      return null;
  }
}

function roleLabel(role: ActionPlanFinancingMap["contacts"][number]["role"]) {
  switch (role) {
    case "funder":
      return "Litigation funder";
    case "broker":
      return "Broker / adviser";
    case "marketplace":
      return "Marketplace / panel";
    case "guidance":
      return "Official guidance";
    default:
      return role;
  }
}

function FinancingMapSection({ map }: { map: ActionPlanFinancingMap }) {
  return (
    <section className="mt-8 border-t border-gold/20 pt-6">
      <h3 className="font-serif text-xl font-semibold text-foreground">
        Financing map — claim to costs
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {map.complexity === "complex" ? "Complex claim profile. " : ""}
        {map.complexityReason}
      </p>

      <ul className="mt-4 space-y-3">
        {map.options.map((opt) => (
          <li
            key={opt.id}
            className="rounded-2xl border border-gold/25 bg-background/80 px-4 py-3"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-medium text-foreground">{opt.title}</p>
              {likelihoodLabel(opt.likelihood) ? (
                <span className="text-xs font-medium text-primary">
                  {likelihoodLabel(opt.likelihood)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{opt.blurb}</p>
            {opt.url ? (
              <a
                href={opt.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
              >
                {opt.sourceLabel || "Source"}
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      {map.contacts.length ? (
        <>
          <h4 className="mt-6 font-serif text-lg font-semibold text-foreground">
            Who can help with financing
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Funders and brokers are selective — many claims will not be funded. Guidance links apply to everyone.
          </p>
          <ul className="mt-3 space-y-3">
            {map.contacts.map((c) => (
              <li
                key={c.id}
                className="rounded-2xl border border-border/50 bg-background/70 px-4 py-3"
              >
                <p className="font-medium text-foreground">{c.name}</p>
                <p className="mt-0.5 text-xs font-medium text-primary">{roleLabel(c.role)}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{c.blurb}</p>
                {c.url ? (
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-xs text-primary underline underline-offset-2"
                  >
                    Open site
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{map.honestNote}</p>
    </section>
  );
}

function downloadBriefPdf(brief: LawyerBriefInput) {
  const bytes = buildLawyerBriefPdf(brief);
  const blob = new Blob([Uint8Array.from(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = briefFilename(brief.title);
  a.click();
  URL.revokeObjectURL(url);
}

function FreeServicesPanel({
  services,
  guide,
  nation,
  defaultOpen,
}: {
  services: ActionPlanFreeService[];
  guide?: ActionPlan["freeAdviceGuide"];
  nation?: Nation | null;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  // Hide services that don't cover the user's nation; nation-specific ones first.
  const visible = orderForNation(filterByNation(services, nation), nation);
  if (!visible.length) return null;

  return (
    <section className="mt-6 rounded-2xl border-2 border-primary/25 bg-primary/5 p-4 md:p-5">
      <h3 className="font-serif text-xl font-semibold text-foreground">Who can help</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Before paying, get free advice first. These can help at no cost.
        {guide ? ` Using the ${guide.nationLabel} free-advice guide.` : ""}
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 sm:w-auto"
        >
          Show me free services
        </button>
      ) : (
        <>
          <ul className="mt-4 space-y-3">
            {visible.map((s) => (
              <li
                key={s.id}
                className="rounded-2xl border border-gold/25 bg-background/90 px-4 py-3"
              >
                <p className="font-medium text-foreground">{s.name}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.blurb}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
                  {s.phone ? <span>{s.phone}</span> : null}
                  {s.url ? (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      Open {s.name.split("—")[0]?.trim() || "site"}
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {guide ? (
            <div className="mt-4 space-y-2 text-xs text-muted-foreground">
              {guide.notes.slice(0, 2).map((n, i) => (
                <p key={i} className="leading-relaxed">
                  {n}
                </p>
              ))}
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-primary">
                <a
                  href={guide.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  {guide.pdfLabel}
                </a>
                <a
                  href={guide.hubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  All Pro Bono Week guides
                </a>
              </div>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-3 text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Hide free services
          </button>
        </>
      )}
    </section>
  );
}

function SolicitorFirmCard({
  firm,
  kind,
  story,
  title,
  plan,
  brief,
}: {
  firm: ActionPlanSolicitor;
  kind?: DisputeKind | null;
  story?: string;
  title?: string;
  plan?: ActionPlan | null;
  brief?: LawyerBriefInput | null;
}) {
  const [showReviews, setShowReviews] = useState(false);
  const [costNote, setCostNote] = useState<string | null>(null);
  const service = serviceLabelForKind(kind);
  const sraRequired = sraRequiresPublishedPrices(kind);
  const costs = firm.publishedCosts;
  const reviews = firm.reviews;

  function requestCosts() {
    const { mailtoUrl } = buildCostRequestEmail({
      firm,
      kind,
      story: brief?.summary || story,
      plan: plan || brief?.actionPlan || null,
      profileAnswers: brief?.profileAnswers || null,
      fundingPreference: brief?.fundingPreference || null,
      locationHint:
        brief?.profileAnswers?.solicitorLocation ||
        plan?.solicitorLocation ||
        null,
      clientName: brief?.clientName || null,
    });
    if (brief) {
      try {
        downloadBriefPdf(brief);
        setCostNote(
          `PDF brief downloaded — attach it in your email. We BCC ${COST_REQUEST_BCC} so we can learn typical costs.`,
        );
      } catch {
        setCostNote(
          `Opening your email. We BCC ${COST_REQUEST_BCC}. Download your brief from Your case if you want to attach the PDF.`,
        );
      }
    } else {
      setCostNote(
        `Opening your email with a triage summary. We BCC ${COST_REQUEST_BCC}. Sign in and open Your case to attach a PDF brief.`,
      );
    }
    window.location.href = mailtoUrl;
  }

  return (
    <li className="rounded-2xl border border-gold/25 bg-background/90 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-medium text-foreground">{firm.name}</p>
        {firm.legalAid ? (
          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
            Legal aid
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{firm.blurb}</p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
        {[firm.city, firm.postcode].filter(Boolean).length ? (
          <span className="text-muted-foreground">
            {[firm.city, firm.postcode].filter(Boolean).join(" · ")}
          </span>
        ) : null}
        {firm.phone ? <span>{firm.phone}</span> : null}
        {firm.url ? (
          <a
            href={firm.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            SRA profile
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => setShowReviews((v) => !v)}
          className="underline underline-offset-2"
        >
          {showReviews ? "Hide reviews" : "Reviews"}
        </button>
      </div>

      {showReviews ? (
        <div className="mt-3 rounded-xl border border-border/50 bg-background/80 px-3 py-2.5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Reviews on Legal Shaman
          </p>
          {reviews?.rating || reviews?.reviewCount || reviews?.summary ? (
            <>
              {reviews.summary ? (
                <p className="mt-1 text-foreground/90">{reviews.summary}</p>
              ) : (
                <p className="mt-1 text-foreground/90">
                  {reviews.rating ? `${reviews.rating.toFixed(1)} rating` : "Rating on file"}
                  {reviews.reviewCount
                    ? ` · ${reviews.reviewCount} review${reviews.reviewCount === 1 ? "" : "s"}`
                    : ""}
                </p>
              )}
              {reviews.snippets?.length ? (
                <ul className="mt-2 space-y-2">
                  {reviews.snippets.map((snip, i) => (
                    <li key={i} className="text-xs leading-relaxed text-muted-foreground">
                      “{snip.text}”
                      {snip.source ? (
                        <span className="mt-0.5 block text-[10px] text-muted-foreground/80">
                          {snip.source}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="mt-1 text-muted-foreground">
              No reviews on Legal Shaman yet for this firm. We keep ratings here when we have them
              so you do not have to leave the site.
            </p>
          )}
        </div>
      ) : null}

      <div className="mt-3 rounded-xl border border-border/40 bg-background/60 px-3 py-2.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          Costs for {service}
        </p>
        {costs ? (
          <>
            <p className="mt-1 text-sm leading-relaxed text-foreground/90">{costs.summary}</p>
            {costs.sourceUrl ? (
              <a
                href={costs.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-xs text-primary underline underline-offset-2"
              >
                Firm fees / website
              </a>
            ) : null}
          </>
        ) : (
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {sraRequired
              ? `SRA rules usually require firms to publish prices for ${service}. We do not have their published figures here yet.`
              : `We do not have published ${service} fees for this firm on Legal Shaman yet (family/divorce fees are often voluntary, not an SRA-mandated price list).`}
          </p>
        )}
        <button
          type="button"
          onClick={requestCosts}
          className="mt-2 inline-flex h-9 items-center justify-center rounded-lg border border-primary/35 bg-primary/5 px-3 text-xs font-semibold text-primary hover:bg-primary/10"
        >
          {firm.email ? "Email them for costs" : "Ask for costs (opens email)"}
        </button>
        {costNote ? <p className="mt-2 text-[11px] text-muted-foreground">{costNote}</p> : null}
      </div>
    </li>
  );
}

function SolicitorSearchPanel({
  initialSolicitors,
  initialMode,
  initialLocation,
  kind,
  story,
  title,
  plan,
  brief,
  onPlanPatch,
}: {
  initialSolicitors: ActionPlanSolicitor[];
  initialMode?: ActionPlan["solicitorMatchMode"];
  initialLocation?: string | null;
  kind?: DisputeKind | null;
  story?: string;
  title?: string;
  plan?: ActionPlan | null;
  brief?: LawyerBriefInput | null;
  onPlanPatch?: (patch: Partial<ActionPlan>) => void;
}) {
  // Always start behind the CTA — even if an older plan already had solicitor hits.
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [solicitors, setSolicitors] = useState<ActionPlanSolicitor[]>([]);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [matchNotice, setMatchNotice] = useState<string | null>(null);
  const [location, setLocation] = useState(initialLocation || "");
  const [legalAidOnly, setLegalAidOnly] = useState(false);
  const [mode, setMode] = useState<ActionPlan["solicitorMatchMode"]>(
    initialMode || (initialLocation ? "local" : "unsure"),
  );
  const cachedInitial = initialSolicitors;
  // Family problems get a separate mediator search alongside the solicitors.
  const showMediators = detectLegalAidAreas({ kind, story }).areas.includes("family");

  async function runSearch(opts: {
    locationHint: string;
    mode: ActionPlan["solicitorMatchMode"];
    legalAidOnly: boolean;
  }) {
    if (!story?.trim()) {
      setError("We need a short description of your matter before searching solicitors.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(resolveApiUrl("/api/cases/recommend-solicitors"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: kind || "general",
          story,
          mode: opts.mode || "unsure",
          locationHint: opts.locationHint || "",
          legalAidOnly: opts.legalAidOnly,
          providerType: "solicitor",
          nation: normalizeNation(plan?.nation) ?? undefined,
        }),
      });
      if (!res.ok) {
        setError("Solicitor search failed — try again in a moment.");
        return;
      }
      const data = (await res.json()) as {
        solicitors?: ActionPlanSolicitor[];
        notice?: { heading: string; body: string } | null;
        locationNotice?: string;
        matchNotice?: string;
      };
      if (data.notice) {
        // The place they typed is in Scotland / Northern Ireland: say so instead of "no matches".
        setSolicitors([]);
        setLocationNotice(null);
        setError(`${data.notice.heading}. ${data.notice.body}`);
        return;
      }
      const next = data.solicitors || [];
      setSolicitors(next);
      setLocationNotice(data.locationNotice || null);
      // Set when these are the nearest providers of any kind rather than specialists.
      setMatchNotice(data.matchNotice || null);
      setMode(opts.mode);
      onPlanPatch?.({
        matchedSolicitors: next,
        solicitorMatchMode: opts.mode,
        solicitorLocation: opts.locationHint || null,
      });
      if (!next.length && data.locationNotice) {
        setError(data.locationNotice);
      } else if (!next.length) {
        setError(
          opts.legalAidOnly
            ? opts.locationHint
              ? `No legal aid matches near “${opts.locationHint}” yet — try a nearby town, or untick Legal aid.`
              : "No legal aid matches yet — add a town or postcode, or untick Legal aid."
            : opts.locationHint
              ? `No SRA matches near “${opts.locationHint}” yet — try a nearby town or a broader postcode area.`
              : "No solicitor matches yet — add a town or postcode to refine.",
        );
      }
    } catch {
      setError("Solicitor search failed — check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const subtitle = locationNotice
    ? locationNotice
    : legalAidOnly
    ? location.trim()
      ? `Legal aid providers near ${location.trim()}.`
      : "Legal aid providers from our index."
    : mode === "local" && location.trim()
      ? `From our SRA register near ${location.trim()}.`
      : mode === "local"
        ? "From our SRA register near you."
        : "From our SRA register — refine by town or postcode if you want someone closer.";

  return (
    <section className="mt-6 rounded-2xl border border-border/60 bg-background/70 p-4 md:p-5">
      <h3 className="font-serif text-xl font-semibold text-foreground">
        Need a solicitor instead?
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        If the free services above are not enough, you can search regulated firms next. You can
        refine by city or postcode, and tick Legal aid if you need a legal-aid provider.
      </p>

      {!started ? (
        <button
          type="button"
          onClick={() => {
            setStarted(true);
            if (cachedInitial.length && !location.trim() && !legalAidOnly) {
              setSolicitors(cachedInitial);
              return;
            }
            void runSearch({
              locationHint: location.trim(),
              mode: location.trim() ? "local" : "unsure",
              legalAidOnly,
            });
          }}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl border-2 border-primary/40 bg-background px-5 text-sm font-semibold text-primary hover:bg-primary/10 sm:w-auto"
        >
          If these don’t help, look for a solicitor
        </button>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Refine by town or postcode (optional)
              </span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Leeds or LS1"
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none ring-primary focus:ring-2"
              />
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                void runSearch({
                  locationHint: location.trim(),
                  mode: location.trim() ? "local" : "unsure",
                  legalAidOnly,
                })
              }
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {loading ? "Searching…" : location.trim() ? "Refine search" : "Search solicitors"}
            </button>
          </div>

          <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={legalAidOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setLegalAidOnly(next);
                void runSearch({
                  locationHint: location.trim(),
                  mode: location.trim() ? "local" : "unsure",
                  legalAidOnly: next,
                });
              }}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
            />
            <span>
              Legal aid only{" "}
              <span className="text-muted-foreground">
                (show firms / providers that offer legal aid; mediators are listed separately)
              </span>
              {legalAidOnly ? (
                <a
                  href="https://www.gov.uk/check-legal-aid"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-xs text-primary underline underline-offset-2"
                >
                  Also check legal aid on GOV.UK
                </a>
              ) : null}
            </span>
          </label>

          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

          {solicitors.length ? (
            <>
              {matchNotice ? (
                <p
                  role="status"
                  className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-foreground"
                >
                  <span className="font-semibold">Not specialists: </span>
                  {matchNotice}
                </p>
              ) : null}
              <p className="mt-4 text-sm text-muted-foreground">{subtitle}</p>
              <ul className="mt-3 space-y-3">
                {solicitors.map((s) => (
                  <SolicitorFirmCard
                    key={s.id}
                    firm={s}
                    kind={kind}
                    story={story}
                    title={title}
                    plan={plan}
                    brief={brief}
                  />
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                Always verify the firm on the{" "}
                <a
                  href="https://www.sra.org.uk/consumers/register/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  SRA register
                </a>{" "}
                before you instruct anyone. Cost-request emails BCC Legal Shaman (
                {COST_REQUEST_BCC}) so we can learn typical fees.
              </p>
            </>
          ) : loading ? (
            <p className="mt-4 text-sm text-muted-foreground">
              {legalAidOnly ? "Searching legal aid providers…" : "Searching the SRA register…"}
            </p>
          ) : null}
        </>
      )}
      {showMediators ? (
        <MediatorSection location={location} nation={normalizeNation(plan?.nation) ?? undefined} story={story} kind={kind} />
      ) : null}
    </section>
  );
}

/** Direct Access (Public Access) barristers: paid advocacy without a solicitor first. */
function BarristerSearchPanel({
  kind,
  story,
  plan,
  initialLocation,
}: {
  kind?: DisputeKind | null;
  story?: string;
  plan?: ActionPlan | null;
  initialLocation?: string | null;
}) {
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [barristers, setBarristers] = useState<DirectAccessHit[]>([]);
  const [location, setLocation] = useState(initialLocation || "");
  const [litigationOnly, setLitigationOnly] = useState(false);

  async function runSearch(opts: {
    locationHint: string;
    preferConductOfLitigation: boolean;
  }) {
    if (!story?.trim()) {
      setError("We need a short description of your matter before searching barristers.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(resolveApiUrl("/api/cases/recommend-barristers"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: kind || "general",
          story,
          locationHint: opts.locationHint || "",
          preferConductOfLitigation: opts.preferConductOfLitigation,
          nation: normalizeNation(plan?.nation) ?? undefined,
        }),
      });
      if (!res.ok) {
        setError("Direct Access search failed. Try again in a moment.");
        return;
      }
      const data = (await res.json()) as {
        barristers?: DirectAccessHit[];
        notice?: { heading: string; body: string } | null;
      };
      if (data.notice) {
        setBarristers([]);
        setError(`${data.notice.heading}. ${data.notice.body}`);
        return;
      }
      const next = data.barristers || [];
      setBarristers(next);
      if (!next.length) {
        setError(
          opts.locationHint
            ? `No Direct Access matches near “${opts.locationHint}” yet. Try a nearby town, or browse the full directory.`
            : "No Direct Access matches yet. Add a town or postcode, or browse the full directory.",
        );
      }
    } catch {
      setError("Direct Access search failed. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-border/60 bg-background/70 p-4 md:p-5">
      <h3 className="font-serif text-xl font-semibold text-foreground">
        Prefer a Direct Access barrister?
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Some barristers accept instructions without a solicitor (Direct Access / Public Access).
        This is paid help. Keep using the free services above first. Browse all verified listings on
        the{" "}
        <Link
          href="/direct-access-barristers"
          className="text-primary underline underline-offset-2"
        >
          Direct Access directory
        </Link>
        .
      </p>

      {!started ? (
        <button
          type="button"
          onClick={() => {
            setStarted(true);
            void runSearch({
              locationHint: location.trim(),
              preferConductOfLitigation: litigationOnly,
            });
          }}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl border-2 border-primary/40 bg-background px-5 text-sm font-semibold text-primary hover:bg-primary/10 sm:w-auto"
        >
          Search Direct Access barristers
        </button>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Refine by town or postcode (optional)
              </span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Manchester or M1"
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none ring-primary focus:ring-2"
              />
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                void runSearch({
                  locationHint: location.trim(),
                  preferConductOfLitigation: litigationOnly,
                })
              }
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {loading ? "Searching…" : "Search barristers"}
            </button>
          </div>

          <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={litigationOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setLitigationOnly(next);
                void runSearch({
                  locationHint: location.trim(),
                  preferConductOfLitigation: next,
                });
              }}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
            />
            <span>
              Prefer conduct of litigation{" "}
              <span className="text-muted-foreground">
                (barristers authorised to conduct litigation)
              </span>
            </span>
          </label>

          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

          {barristers.length ? (
            <>
              <p className="mt-4 text-sm text-muted-foreground">
                From our verified Direct Access directory
                {location.trim() ? ` near ${location.trim()}` : ""}.
              </p>
              <ul className="mt-3 space-y-3">
                {barristers.map((b) => (
                  <li
                    key={b.id}
                    className="rounded-2xl border border-gold/25 bg-background/90 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-medium text-foreground">{b.title}</p>
                      {b.conductOfLitigation ? (
                        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          Conduct of litigation
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{b.blurb}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
                      <span className="text-muted-foreground">{b.chambersName}</span>
                      {[b.city, b.postcode].filter(Boolean).length ? (
                        <span className="text-muted-foreground">
                          {[b.city, b.postcode].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                      {b.phone ? <span>{b.phone}</span> : null}
                      {b.email ? (
                        <a
                          href={`mailto:${b.email}`}
                          className="underline underline-offset-2"
                        >
                          {b.email}
                        </a>
                      ) : null}
                      {b.url ? (
                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          Chambers contact
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                Always verify the barrister on the{" "}
                <a
                  href="https://www.barstandardsboard.org.uk/for-the-public/search-a-barristers-record.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  BSB Barristers&apos; Register
                </a>{" "}
                before you instruct anyone.
              </p>
            </>
          ) : loading ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Searching Direct Access barristers…
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

type MediatorLink = { name: string; url: string; blurb: string };

/** Family mediators are a different service from solicitors, so they get their own search and list. */
function MediatorSection({
  location,
  nation,
  story,
  kind,
}: {
  location: string;
  nation?: Nation;
  story?: string;
  kind?: DisputeKind | null;
}) {
  const [place, setPlace] = useState(location);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [mediators, setMediators] = useState<ActionPlanSolicitor[]>([]);
  const [links, setLinks] = useState<MediatorLink[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    if (!place.trim()) {
      setError("Add a town or postcode to find mediators near you.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(resolveApiUrl("/api/cases/recommend-solicitors"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: kind || "general",
          story: story || "family mediation",
          mode: "local",
          locationHint: place.trim(),
          providerType: "mediator",
          nation,
        }),
      });
      if (!res.ok) {
        setError("Mediator search failed — try again in a moment.");
        return;
      }
      const data = (await res.json()) as {
        mediators?: ActionPlanSolicitor[];
        directoryLinks?: MediatorLink[];
        notice?: { heading: string; body: string } | null;
        locationNotice?: string;
      };
      setSearched(true);
      if (data.notice) {
        setMediators([]);
        setLinks([]);
        setError(`${data.notice.heading}. ${data.notice.body}`);
        return;
      }
      setMediators(data.mediators || []);
      setLinks(data.directoryLinks || []);
      setNotice(data.locationNotice || null);
    } catch {
      setError("Mediator search failed — check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 border-t border-border/60 pt-5" data-testid="mediator-section">
      <h4 className="font-serif text-lg font-semibold text-foreground">Prefer to agree things with a mediator?</h4>
      <p className="mt-1 text-sm text-muted-foreground">
        Family mediators help you agree arrangements for children or money without going to court. They are not
        solicitors and they are listed separately from the solicitors above. Legal aid can pay for mediation if you
        qualify.
      </p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block font-medium text-foreground">Town or postcode</span>
          <input
            type="text"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="e.g. Tunbridge Wells or TN1"
            className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none ring-primary focus:ring-2"
          />
        </label>
        <button
          type="button"
          disabled={loading}
          onClick={() => void search()}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border-2 border-primary/40 bg-background px-5 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-60"
        >
          {loading ? "Searching…" : "Find a family mediator"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
      {searched && mediators.length ? (
        <>
          {notice ? <p className="mt-3 text-sm text-muted-foreground">{notice}</p> : null}
          <ul className="mt-3 space-y-3">
            {mediators.map((m) => (
              <li key={m.id} className="rounded-2xl border border-gold/25 bg-background/90 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium text-foreground">{m.name}</p>
                  <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    {m.listingSource === "legal_aid_directory" ? "Mediator · legal aid" : "Mediator"}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{m.matchReason || m.blurb}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
                  {[m.city, m.postcode].filter(Boolean).length ? (
                    <span className="text-muted-foreground">{[m.city, m.postcode].filter(Boolean).join(" · ")}</span>
                  ) : null}
                  {m.phone ? <span>{m.phone}</span> : null}
                  {m.website ? (
                    <a href={m.website} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      Website
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : searched && !error ? (
        <p className="mt-3 text-sm text-muted-foreground">{notice || "No family mediators found near that place yet."}</p>
      ) : null}
      {links.length ? (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                {l.name}
              </a>
              {" — "}
              {l.blurb}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Soft-fix older jammed option paragraphs so bullets still space out. */
function normalizeDetail(detail: string): string {
  let trimmed = detail
    .replace(/\[Source\]\((https?:\/\/[^)\s]+)\)/gi, " (Source)")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/([.!?])([A-Za-z])/g, "$1 $2")
    .trim();
  if (!trimmed) return "";
  if (trimmed.includes("\n") || /(?:^|\n)\s*[•*-]\s+/.test(trimmed)) return trimmed;

  // Split before common option titles when older plans jammed them into one line.
  trimmed = trimmed
    .replace(/\s+This is guidance to help you act[^.]*\./gi, "")
    .replace(
      /\s+(?=(?:Talk or write|Keep a log|Council or mediation|Apply together|Apply on your own|Children arrangements|Money and property|Agree without|Confirm your tenancy|Gather evidence|Raise it(?: at work)?|Escalation routes|ACAS|Employment tribunal|Complain to the trader|Card or finance|Alternative dispute|Sort priority|Budget and contact|Formal options|Clarify the problem|Get a free check)[:])/g,
      "\n• ",
    );

  if (trimmed.includes("\n• ")) {
    const [overview, ...rest] = trimmed.split("\n");
    return [overview.trim(), "", ...rest.map((l) => l.trim()).filter(Boolean)].join("\n");
  }

  // Generic: "Title: explanation. Title2: explanation"
  const parts = trimmed.split(/(?<=\.)\s+(?=[A-Z][^.]{0,48}:\s)/);
  if (parts.length < 2) return trimmed;
  const [overview, ...rest] = parts;
  return [overview, "", ...rest.map((p) => `• ${p.trim()}`)].join("\n");
}

/** Render plan detail with spaced paragraphs and proper bullet lists. */
function StepDetail({ detail }: { detail: string }) {
  const blocks = normalizeDetail(detail)
    .split(/\n\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (!blocks.length) return null;

  return (
    <div className="mt-2 space-y-3 text-sm leading-relaxed text-foreground/85 md:text-[0.95rem]">
      {blocks.map((block, i) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const bulletLines = lines.filter((l) => /^[-•*]\s+/.test(l));
        const isList = bulletLines.length >= 1 && bulletLines.length === lines.length;

        if (isList) {
          return (
            <ul key={i} className="list-none space-y-2.5 pl-0">
              {lines.map((line, j) => (
                <li key={j} className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {line.replace(/^[-•*]\s+/, "")}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        // Mixed: lead sentence then bullets
        if (bulletLines.length > 0) {
          const lead = lines.filter((l) => !/^[-•*]\s+/.test(l));
          const bullets = lines.filter((l) => /^[-•*]\s+/.test(l));
          return (
            <div key={i} className="space-y-2.5">
              {lead.map((line, j) => (
                <p key={`l-${j}`}>{line}</p>
              ))}
              <ul className="list-none space-y-2.5 pl-0">
                {bullets.map((line, j) => (
                  <li key={j} className="flex gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden />
                    <span className="min-w-0 flex-1">
                      {line.replace(/^[-•*]\s+/, "")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        return (
          <p key={i} className="whitespace-pre-wrap">
            {block}
          </p>
        );
      })}
    </div>
  );
}

function PracticalChecklist({
  kind,
  plan,
  advocateChecklist,
  onAskStep,
}: {
  kind?: DisputeKind | null;
  plan: ActionPlan;
  advocateChecklist?: string[];
  onAskStep?: (question: string) => void;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const guide = getProcessGuide(kind || "general");
  const gather = plan.steps.find((s) => s.id === "gather");

  const items: Array<{ id: string; title: string; summary?: string; url?: string }> =
    advocateChecklist && advocateChecklist.length > 0
      ? advocateChecklist.map((text) => ({
          id: hashChecklistItem(text),
          title: text,
        }))
      : [
          ...(gather
            ? [
                {
                  id: "gather-evidence",
                  title: "Gather your papers and dates",
                  summary: gather.detail,
                },
              ]
            : []),
          ...guide.options.slice(0, 4).map((o) => ({
            id: `opt-${o.id}`,
            title: o.title,
            summary: o.explanation,
            url: o.url,
          })),
        ];

  const doneCount = items.filter((i) => checked[i.id]).length;

  return (
    <section className="mt-4 rounded-2xl border border-gold/30 bg-background/85 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold text-foreground">
          Practical checklist
        </h3>
        <span className="text-xs font-medium text-muted-foreground">
          {doneCount} of {items.length} ticked
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Tick items off as you go, or click Ask about this to query any step in chat.
      </p>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => {
          const isDone = Boolean(checked[item.id]);
          return (
            <li
              key={item.id}
              className="rounded-xl border border-border/60 bg-background/90 px-3 py-2.5"
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() =>
                    setChecked((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-border text-primary focus:ring-primary"
                  aria-label={`Mark ${item.title} as done`}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium ${
                      isDone ? "line-through text-muted-foreground" : "text-foreground"
                    }`}
                  >
                    {item.title}
                  </p>
                  {item.summary ? (
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {item.summary}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    {onAskStep ? (
                      <button
                        type="button"
                        onClick={() => onAskStep(`Tell me more about: ${item.title}`)}
                        className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        Ask about this
                      </button>
                    ) : null}
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                      >
                        Official guide
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EmergencyHelpBanner() {
  return (
    <section
      aria-label="Emergency contacts"
      className="mt-4 rounded-2xl border-2 border-red-500/40 bg-red-50/90 p-4 text-red-950 dark:bg-red-950/30 dark:text-red-100"
    >
      <p className="text-xs font-bold uppercase tracking-wide">Immediate safety and emergency help</p>
      <ul className="mt-2 space-y-1.5 text-sm">
        <li>
          <strong>Immediate danger:</strong> Call <strong>999</strong> now.
        </li>
        <li>
          <strong>National Domestic Abuse Helpline (24/7):</strong>{" "}
          <a href="tel:08082000247" className="font-semibold underline">
            0808 2000 247
          </a>
        </li>
        <li>
          <strong>Shelter emergency housing helpline:</strong>{" "}
          <a href="tel:08088004444" className="font-semibold underline">
            0808 800 4444
          </a>
        </li>
      </ul>
    </section>
  );
}

function MatchedProvidersStrip({
  heading,
  providerLabel,
  providers,
  miamNote,
}: {
  heading: string;
  providerLabel: "Mediator" | "Solicitor";
  providers: ActionPlanSolicitor[];
  miamNote?: boolean;
}) {
  if (!providers.length) return null;
  return (
    <section className="mt-4 rounded-2xl border border-gold/30 bg-background/85 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold text-foreground">{heading}</h3>
        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
          {providerLabel}
        </span>
      </div>
      {miamNote ? (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          For most family court applications in England and Wales, you are expected to attend a Mediation Information and Assessment Meeting (MIAM) first unless an exemption applies (such as domestic abuse).
        </p>
      ) : null}
      <ul className="mt-3 space-y-2.5">
        {providers.slice(0, 3).map((p) => (
          <li
            key={p.id}
            className="rounded-xl border border-border/60 bg-background/95 px-3.5 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">{p.name}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-secondary/70 px-2 py-0.5 text-[10px] font-medium text-foreground">
                  {providerLabel}
                </span>
                {p.legalAid ? (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    Legal aid
                  </span>
                ) : null}
              </div>
            </div>
            {p.distanceMiles !== undefined || p.city || p.postcode ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {[
                  p.distanceMiles !== undefined
                    ? `${p.distanceMiles.toFixed(1)} miles away`
                    : null,
                  p.city || null,
                  p.postcode || null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
              {p.phone ? (
                <a href={`tel:${p.phone.replace(/\s+/g, "")}`} className="font-medium underline underline-offset-2">
                  {p.phone}
                </a>
              ) : null}
              {p.website ? (
                <a
                  href={p.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  Website
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ActionPlanView({
  plan,
  title = "Your checklist and free services",
  kind,
  story,
  preferFreeOpen = true,
  compact = false,
  advocateChecklist,
  onAskStep,
  brief,
  onPlanPatch,
}: {
  plan: ActionPlan;
  title?: string;
  kind?: DisputeKind | null;
  story?: string;
  /** When true, expand free services without an extra click. */
  preferFreeOpen?: boolean;
  /** When true (inline in chat), keep long reference sections behind a toggle. */
  compact?: boolean;
  /** Optional tailored checklist items from Advocate mode. */
  advocateChecklist?: string[];
  /** Called when the user clicks "Ask about this" on a checklist item. */
  onAskStep?: (question: string) => void;
  /** Optional matter brief for cost-request PDF attachment. */
  brief?: LawyerBriefInput | null;
  onPlanPatch?: (patch: Partial<ActionPlan>) => void;
}) {
  const [showDetails, setShowDetails] = useState(!compact);
  const freeServices = plan.freeServices || [];
  const nation: Nation | null = normalizeNation(plan.nation) ?? normalizeNation(plan.freeAdviceGuide?.nation);
  const directoriesApply = directoriesCoverNation(nation);
  const matchedSolicitors = plan.matchedSolicitors || [];
  const matchedMediators = plan.matchedMediators || [];
  const helpRouting = plan.helpRouting || brief?.profileAnswers?.helpRouting;
  const caseSummary = plan.caseSummary || brief?.profileAnswers?.caseSummary || null;
  const escalated = Boolean(brief?.profileAnswers?.escalatedToSummary);
  const showSummaryCard = shouldShowCaseSummary(caseSummary, escalated);
  const financingMap = plan.financingMap || null;
  const legalAidMap = plan.legalAidMap || null;
  const ucMap = plan.universalCreditMap || null;
  const timeline = plan.timeline || [];
  const costBrief: LawyerBriefInput | null =
    brief ||
    ({
      title: title || "Your situation",
      summary: story || null,
      matterType: kind || null,
      actionPlan: plan,
      profileAnswers: null,
      fundingPreference: null,
      generatedAt: new Date().toISOString(),
    } satisfies LawyerBriefInput);
  if (helpRouting?.urgency === "emergency") {
    return (
      <section className="rounded-3xl border-2 border-red-500/40 bg-card/95 p-4 shadow-sm md:p-6">
        <EmergencyHelpBanner />
      </section>
    );
  }

  return (
    <section className="rounded-3xl border-2 border-gold/30 bg-card/95 p-4 shadow-sm md:p-6">
      <h2 className="font-serif text-xl font-semibold text-foreground md:text-2xl">{title}</h2>
      <p className="mt-1 text-xs text-muted-foreground md:text-sm">
        Free help first, then a mediator, solicitor, or Direct Access barrister if you need one.
        Signposting only, not legal advice.
      </p>

      {/* 1) Practical checklist */}
      <PracticalChecklist
        kind={kind}
        plan={plan}
        advocateChecklist={advocateChecklist}
        onAskStep={onAskStep}
      />

      {/* 2) Who can help: free advice -> mediators -> solicitors */}
      <FreeServicesPanel
        services={freeServices}
        guide={plan.freeAdviceGuide}
        nation={nation}
        defaultOpen={preferFreeOpen}
      />

      {directoriesApply && matchedMediators.length > 0 ? (
        <MatchedProvidersStrip
          heading="Matched mediators near you"
          providerLabel="Mediator"
          providers={matchedMediators}
          miamNote={Boolean(helpRouting?.miamApplies)}
        />
      ) : null}

      {directoriesApply && matchedSolicitors.length > 0 ? (
        <MatchedProvidersStrip
          heading={
            helpRouting?.legalAidOnly
              ? "Matched legal aid solicitors near you"
              : "Matched solicitors near you"
          }
          providerLabel="Solicitor"
          providers={matchedSolicitors}
        />
      ) : null}

      {directoriesApply ? (
        <>
          <SolicitorSearchPanel
            initialSolicitors={matchedSolicitors}
            initialMode={plan.solicitorMatchMode}
            initialLocation={plan.solicitorLocation}
            kind={kind}
            story={story}
            title={title}
            plan={plan}
            brief={costBrief}
            onPlanPatch={onPlanPatch}
          />
          <BarristerSearchPanel
            kind={kind}
            story={story}
            plan={plan}
            initialLocation={plan.solicitorLocation}
          />
        </>
      ) : (
        <NationNotice nation={nation} />
      )}

      {/* 3) Case Summary card */}
      {showSummaryCard && caseSummary ? (
        <CaseSummaryCard summary={caseSummary} brief={costBrief} />
      ) : null}
      {showSummaryCard && caseSummary ? <CaseManagerUpgradeCard /> : null}

      {compact && !showDetails ? (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gold/20 pt-4">
          <button
            type="button"
            onClick={() => setShowDetails(true)}
            className="inline-flex h-9 items-center rounded-xl border border-primary/40 bg-background px-3.5 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            Show full timeline, legal aid &amp; financing details
          </button>
          <a
            href={`/financing?kind=${encodeURIComponent(kind || "general")}&story=${encodeURIComponent((story || title || "").slice(0, 400))}`}
            className="inline-flex h-9 items-center rounded-xl border border-border/70 bg-background px-3 text-xs font-medium text-foreground/80 hover:border-primary/40"
          >
            Open financing tool
          </a>
        </div>
      ) : null}

      {showDetails ? (
        <>
          {timeline.length ? (
            <div className="mt-6 rounded-2xl border border-primary/20 bg-primary/5 p-4">
              <h3 className="font-serif text-lg font-semibold text-foreground">Your timeline</h3>
              <ol className="mt-3 space-y-3">
                {timeline.map((item) => (
                  <li key={item.id} className="text-sm">
                    <p className="font-medium text-foreground">
                      {item.band === "this_week"
                        ? "This week"
                        : item.band === "before_deadline"
                          ? "Before deadline"
                          : "Later"}
                      {": "}
                      {item.label}
                    </p>
                    <p className="mt-1 text-muted-foreground leading-relaxed">{item.detail}</p>
                    {item.dueHint ? (
                      <p className="mt-1 text-xs font-medium text-primary">Diary: {item.dueHint}</p>
                    ) : null}
                    {item.wikiPath ? (
                      <p className="mt-1 text-xs">
                        <a
                          href={item.wikiPath}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Read guide{item.wikiTitle ? `: ${item.wikiTitle}` : ""} →
                        </a>
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={`/financing?kind=${encodeURIComponent(kind || "general")}&story=${encodeURIComponent((story || title || "").slice(0, 400))}`}
              className="inline-flex h-9 items-center rounded-xl border border-primary/40 bg-background px-3 text-sm font-medium text-primary hover:bg-primary/10"
            >
              Explore financing options
            </a>
            <a
              href="/blog"
              className="inline-flex h-9 items-center rounded-xl border border-border/70 bg-background px-3 text-sm font-medium text-foreground/80 hover:border-primary/40"
            >
              Browse Blog / wiki
            </a>
          </div>

          <ol className="mt-8 space-y-6 border-t border-gold/20 pt-6">
            {plan.steps
              .filter((step) => {
                if (step.id === "free-services") return false;
                if (step.id === "solicitor-match" || step.id === "solicitors") return false;
                if (financingMap && step.id === "financing") return false;
                if (legalAidMap && step.id === "legal-aid-map") return false;
                if (ucMap && step.id === "universal-credit-map") return false;
                return true;
              })
              .map((step, index) => (
                <li key={step.id} className="flex gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 font-serif text-sm font-bold text-primary">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1 border-b border-border/40 pb-6 last:border-0 last:pb-0">
                    <h3 className="font-serif text-lg font-semibold text-foreground">{step.label}</h3>
                    <StepDetail detail={step.detail} />
                    {step.wikiPath ? (
                      <p className="mt-2 text-xs">
                        <a
                          href={step.wikiPath}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Related guide{step.wikiTitle ? `: ${step.wikiTitle}` : ""} →
                        </a>
                      </p>
                    ) : null}
                    {step.url === "/financing" ? (
                      <p className="mt-2 text-xs">
                        <a
                          href={`/financing?kind=${encodeURIComponent(kind || "general")}&story=${encodeURIComponent((story || "").slice(0, 400))}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Open financing tool →
                        </a>
                      </p>
                    ) : null}
                    {step.spendAdvice ? (
                      <p className="mt-3 text-xs font-medium text-primary">{step.spendAdvice}</p>
                    ) : null}
                  </div>
                </li>
              ))}
          </ol>
          {ucMap ? <UcMapSection map={ucMap} /> : null}
          {legalAidMap && directoriesApply ? <LegalAidMapSection map={legalAidMap} /> : null}
          {financingMap ? <FinancingMapSection map={financingMap} /> : null}
        </>
      ) : null}
    </section>
  );
}
