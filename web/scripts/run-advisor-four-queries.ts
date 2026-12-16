/**
 * Live Ask the Shaman turn for Saif's four regression queries.
 * Requires LLM_API_KEY (OpenRouter) in web/.env.local and a running next server
 * (or set API_BASE). Optionally EXA_API_KEY for live who-can-help.
 *
 *   npx tsx scripts/run-advisor-four-queries.ts [out.json]
 */
import "dotenv/config";
import fs from "node:fs";
import { freeServicesForKind } from "../lib/cases/free-services";
import { understandMatter } from "../lib/cases/understand-matter";

const API_BASE = process.env.API_BASE || "http://localhost:3000";
const QUERIES = [
  "Landlod wont fix my front door",
  "bailifs keep calling about my credit card, cant sleep",
  "boss sacked me after i asked about overtime pay",
  "uc sanction for missing appointment, what do i do",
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

async function main() {
  const outPath = process.argv[2] || "/opt/cursor/artifacts/advisor-live-four-queries.json";
  const key = process.env.LLM_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    console.error("LLM_API_KEY / OPENROUTER_API_KEY not set — cannot run live turns.");
    process.exit(2);
  }

  const rows = [];
  for (const query of QUERIES) {
    const understanding = understandMatter(query);
    const kind =
      understanding.disputeKind === "general" ? understanding.caseArea : understanding.disputeKind;
    const turnRes = await turn(query);
    const recommendServices = await recommend(query, kind);
    const clientFreeServices = freeServicesForKind(
      understanding.disputeKind === "general" ? "housing" : understanding.disputeKind,
      query,
      "england",
    );
    const body = turnRes.body as Record<string, unknown> | null;
    rows.push({
      query,
      status: turnRes.status,
      kind,
      understanding,
      turn: body,
      recommendServices,
      clientFreeServices,
      report: {
        goal: (body as { caseSummary?: { userGoal?: string }; updatedFacts?: { goal?: string } })
          ?.caseSummary?.userGoal ||
          (body as { updatedFacts?: { goal?: string } })?.updatedFacts?.goal ||
          understanding.goal,
        headline: (body as { caseSummary?: { headline?: string } })?.caseSummary?.headline,
        keyFacts: (body as { caseSummary?: { keyFacts?: string[] } })?.caseSummary?.keyFacts,
        nextQuestion: (body as { nextQuestion?: string })?.nextQuestion,
        unknowns: (body as { caseSummary?: { unknowns?: string[] } })?.caseSummary?.unknowns,
        sources: (body as { sources?: Array<{ title: string }> })?.sources,
        whoCanHelp: (
          (recommendServices as { services?: Array<{ name: string }> })?.services ||
          clientFreeServices
        ).map((s: { name: string }) => s.name),
      },
    });
    console.error(`OK ${query} status=${turnRes.status}`);
  }

  fs.mkdirSync(outPath.replace(/\/[^/]+$/, ""), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(rows, null, 2));
  console.log(JSON.stringify(rows.map((r) => ({ query: r.query, report: r.report })), null, 2));
  console.error(`Wrote ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
