/**
 * Live Ask the Shaman turn for Saif's six regression queries.
 * Requires LLM_API_KEY (OpenRouter) in the environment and a running next server
 * (or set API_BASE).
 *
 *   npx tsx scripts/run-advisor-six-queries.ts [out.json]
 */
import "dotenv/config";
import fs from "node:fs";
import { freeServicesForKind } from "../lib/cases/free-services";
import { filterServicesForUnderstanding, understandMatter } from "../lib/cases/understand-matter";
import { filterRelevantHits } from "../lib/cases/advocate-relevance";

const API_BASE = process.env.API_BASE || "http://localhost:3000";
const QUERIES = [
  "Landlod wont fix my front door",
  "bailifs keep calling about my credit card, cant sleep",
  "boss sacked me after i asked about overtime pay",
  "uc sanction for missing appointment, what do i do",
  "ex wont let me see the kids this weekend",
  "home office refused my visa renewal and i am scared of removal",
] as const;

async function recommend(query: string, kind: string) {
  try {
    const res = await fetch(`${API_BASE}/api/cases/recommend-services`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ story: query, kind, nation: "england" }),
    });
    if (!res.ok) return { error: await res.text(), status: res.status };
    return await res.json();
  } catch (e) {
    return { error: String(e) };
  }
}

async function turn(query: string) {
  const res = await fetch(`${API_BASE}/api/cases/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userMessage: query,
      conversationHistory: [],
      currentFacts: {},
      matterType: null,
      nation: "england",
      turnCount: 1,
    }),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body };
}

type TurnBody = {
  reply?: string;
  nextQuestion?: string;
  sources?: Array<{ title: string; url?: string }>;
  caseSummary?: {
    userGoal?: string;
    headline?: string;
    keyFacts?: string[];
    unknowns?: string[];
  };
  updatedFacts?: { goal?: string; missing?: string[] };
  helpRouting?: Record<string, unknown>;
};

async function main() {
  const outPath = process.argv[2] || "/opt/cursor/artifacts/advisor-six-queries-live.json";
  const key = process.env.LLM_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    console.error("LLM_API_KEY / OPENROUTER_API_KEY not set — cannot run live turns.");
    process.exit(2);
  }

  const rows = [];
  for (const query of QUERIES) {
    const understanding = understandMatter(query);
    const kind =
      understanding.disputeKind === "general"
        ? understanding.caseArea === "immigration"
          ? "general"
          : understanding.caseArea
        : understanding.disputeKind;
    const turnRes = await turn(query);
    const recommendServices = await recommend(query, kind === "family" ? "divorce" : kind);
    const clientFreeServices = freeServicesForKind(
      understanding.disputeKind === "general" ? "general" : understanding.disputeKind,
      query,
      "england",
    );
    const body = (turnRes.body || {}) as TurnBody;
    const rawServices =
      (recommendServices as { services?: Array<{ id?: string; name?: string; blurb?: string; url?: string }> })
        ?.services || clientFreeServices;
    const who = filterServicesForUnderstanding(rawServices, understanding, "england");
    const sources = filterRelevantHits(
      (body.sources || []).map((s, i) => ({
        title: s.title,
        summary: s.title,
        score: 100 - i,
        category: understanding.caseArea,
      })),
      [query, understanding.matterLabel, understanding.goal],
    );

    rows.push({
      query,
      status: turnRes.status,
      mode: "live-turn-with-model",
      kind,
      report: {
        goal: body.caseSummary?.userGoal || body.updatedFacts?.goal || understanding.goal,
        headline: body.caseSummary?.headline,
        keyFacts: body.caseSummary?.keyFacts,
        nextQuestion: body.nextQuestion,
        unknowns: body.caseSummary?.unknowns,
        sources: sources.map((s) => s.title),
        whoCanHelp: who.map((s) => s.name),
        reply: body.reply,
      },
      turn: body,
      recommendServices,
    });
    console.error(`OK ${query} status=${turnRes.status}`);
  }

  fs.mkdirSync(outPath.replace(/\/[^/]+$/, "") || ".", { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(rows, null, 2));
  console.log(
    JSON.stringify(
      rows.map((r) => ({ query: r.query, status: r.status, report: r.report })),
      null,
      2,
    ),
  );
  console.error(`Wrote ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
