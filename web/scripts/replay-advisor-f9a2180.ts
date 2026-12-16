/**
 * Replay Saif's f9a2180 live model outputs through current post-processing
 * (preferOutcomeGoal/Headline, buildNeutralCaseSummary, service/source filters).
 *
 * Usage:
 *   npx tsx scripts/replay-advisor-f9a2180.ts [path-to-f9a2180.json] [out.json]
 */
import fs from "node:fs";
import { buildNeutralCaseSummary } from "../lib/cases/advisor-rules";
import { filterRelevantHits } from "../lib/cases/advocate-relevance";
import { freeServicesForKind } from "../lib/cases/free-services";
import {
  filterServicesForUnderstanding,
  preferOutcomeGoal,
  understandMatter,
} from "../lib/cases/understand-matter";
import type { CaseArea, HelpRouting } from "../lib/cases/advocate-types";

const QUERIES = [
  "Landlod wont fix my front door",
  "bailifs keep calling about my credit card, cant sleep",
  "boss sacked me after i asked about overtime pay",
  "uc sanction for missing appointment, what do i do",
] as const;

type PrevRow = {
  query: string;
  understanding?: { goal?: string };
  turn?: {
    nextQuestion?: string;
    updatedFacts?: { goal?: string; missing?: string[] };
    caseSummary?: {
      headline?: string;
      userGoal?: string;
      keyFacts?: string[];
      unknowns?: string[];
      category?: { area?: string; subtype?: string; nation?: string };
      parties?: Array<{ role: string; relationship?: string }>;
      timeline?: Array<{ date?: string; event: string }>;
      documents?: { have?: string[]; missing?: string[] };
      urgency?: string;
      deadlines?: string[];
      stepsAlreadyTaken?: string[];
      suggestedHelp?: string[];
    };
    helpRouting?: HelpRouting;
    sources?: Array<{ title: string; url?: string }>;
  };
  recommendServices?: { services?: Array<{ id?: string; name?: string; blurb?: string; url?: string }> };
};

function main() {
  const inPath =
    process.argv[2] ||
    "/home/ubuntu/.cursor/projects/agent-repos-Legal-Shaman/uploads/advisor-f9a2180-output_2f34.json";
  const outPath = process.argv[3] || "/opt/cursor/artifacts/advisor-postprocess-replay.json";
  const prev = JSON.parse(fs.readFileSync(inPath, "utf8")) as PrevRow[];

  const out = QUERIES.map((q) => {
    const before = prev.find((p) => p.query === q);
    const u = understandMatter(q);
    const area = (u.caseArea === "other" ? "housing" : u.caseArea) as CaseArea;
    const model = before?.turn?.caseSummary;
    const routing: HelpRouting = before?.turn?.helpRouting || {
      needsFreeAdvice: true,
      needsMediator: false,
      needsSolicitor: false,
      urgency: "standard",
      reasons: [],
    };
    const summary = buildNeutralCaseSummary({
      modelSummary: model
        ? {
            headline: model.headline || "",
            category: {
              area: (model.category?.area as CaseArea) || area,
              ...(model.category?.subtype ? { subtype: model.category.subtype } : {}),
              nation: model.category?.nation || "England",
            },
            parties: model.parties || [],
            keyFacts: model.keyFacts || [],
            timeline: model.timeline || [],
            documents: {
              have: model.documents?.have || [],
              missing: model.documents?.missing || [],
            },
            unknowns: [...(model.unknowns || []), ...(before?.turn?.updatedFacts?.missing || [])],
            userGoal: before?.turn?.updatedFacts?.goal || model.userGoal || "",
            urgency: (model.urgency as HelpRouting["urgency"]) || "standard",
            deadlines: model.deadlines || [],
            stepsAlreadyTaken: model.stepsAlreadyTaken || [],
            suggestedHelp: (model.suggestedHelp as Array<"free-advice" | "mediation" | "solicitor">) || [
              "free-advice",
            ],
          }
        : null,
      facts: {
        matterType: area,
        goal: before?.turn?.updatedFacts?.goal || u.goal,
      },
      area,
      nation: "england",
      story: q,
      routing,
    });

    const services = freeServicesForKind(
      u.disputeKind === "general" ? "housing" : u.disputeKind,
      q,
      "england",
    );
    const filteredRecommend = filterServicesForUnderstanding(
      before?.recommendServices?.services || [],
      u,
      "england",
    );
    const sources = filterRelevantHits(
      (before?.turn?.sources || []).map((s, i) => ({
        title: s.title,
        summary: s.title,
        score: 100 - i,
        category: area,
      })),
      // Match turn/route: user message first, then matter label (may contain "redundancy").
      [q, u.matterLabel, u.goal],
    );

    return {
      query: q,
      mode: "postprocess-replay-of-f9a2180-model",
      understanding: {
        goal: u.goal,
        unknowns: u.unknowns,
        qualifyingQuestions: u.qualifyingQuestions,
        matterLabel: u.matterLabel,
        subtype: u.subtype,
      },
      afterPostProcess: {
        goal: preferOutcomeGoal(before?.turn?.updatedFacts?.goal || model?.userGoal, u),
        headline: summary.headline,
        userGoal: summary.userGoal,
        keyFacts: summary.keyFacts,
        unknowns: summary.unknowns,
        nextQuestion: u.qualifyingQuestions[0] || before?.turn?.nextQuestion || null,
        sources: sources.map((s) => ({ title: s.title })),
        whoCanHelp: filteredRecommend.map((s) => ({ id: s.id, name: s.name })),
        clientFreeServices: services.slice(0, 8).map((s) => ({ id: s.id, name: s.name })),
      },
      beforeHighlights: {
        goal: before?.turn?.caseSummary?.userGoal || before?.understanding?.goal,
        headline: before?.turn?.caseSummary?.headline,
        keyFacts: before?.turn?.caseSummary?.keyFacts,
        unknowns: before?.turn?.caseSummary?.unknowns,
        whoCanHelp: (before?.recommendServices?.services || []).map((s) => s.name),
        sources: (before?.turn?.sources || []).map((s) => s.title),
      },
    };
  });

  fs.mkdirSync(outPath.replace(/\/[^/]+$/, ""), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  console.error(`Wrote ${outPath}`);
}

main();
