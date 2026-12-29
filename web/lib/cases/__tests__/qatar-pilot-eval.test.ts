/**
 * Replay checks for the Qatar Airways / pilot job-offer withdrawal scenario.
 * Run: npx tsx --test lib/cases/__tests__/qatar-pilot-eval.test.ts
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { detectDisputeKind } from "../dispute-context";
import {
  buildNeutralCaseSummary,
  classifyCaseArea,
  inferSubtype,
} from "../advisor-rules";
import { filterRelevantHits, issueFocusedSearchQuery } from "../advocate-relevance";
import { freeServicesForKind } from "../free-services";
import { matchFreeServices } from "../../coherence/matchFreeServices";
import { isCitizensAdviceLead } from "../../coherence/matchingRelevance";
import { TurnResponseSchema } from "../advocate-schema";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const STORY = [
  "UK-based pilot signed a Qatar Airways offer letter in August for Type Rated First Officer Boeing.",
  "He had not started yet and took temporary agency flying work with Royal Air Maroc meanwhile.",
  "He asked Qatar about leaving RAM without completing notice; Qatar said he breached the contract",
  "(taking other employment is forbidden) and cited HR POL 403 Conflict of Interest policy.",
  "They then sent a formal email: the necessary approvals required for your employment have not been granted.",
  "In accordance with section 13 of your offer letter, we are unable to proceed with your recruitment.",
].join(" ");

const OPTIONS_ASK =
  "Please list the concrete next steps and options Afzal can take now, including asking Qatar Airways to reconsider, appealing, challenging the decision, mediation, and making a claim.";

const hit = (title: string, summary: string, score: number, category = "") => ({
  title,
  summary,
  score,
  category,
});

describe("Qatar / pilot job-offer scenario", () => {
  test("classifies as employment / job offer withdrawn (not general)", () => {
    assert.equal(detectDisputeKind(STORY), "employment");
    assert.equal(classifyCaseArea(STORY), "employment");
    assert.equal(inferSubtype("employment", STORY), "job offer withdrawn");
  });

  test("wiki sources drop Covid flight-refund, house-sale, and Wills noise", () => {
    const query = issueFocusedSearchQuery(STORY, "employment");
    assert.match(query, /employ|offer|contract|recruit/i);
    assert.ok(!/\bqatar\b/i.test(query.split(" ").slice(0, 8).join(" ")) || /employ/i.test(query));

    const hits = [
      hit(
        "Get a cancelled flight refund from Qatar Airways during Covid",
        "Refund for cancelled Qatar flight",
        90,
        "Consumer",
      ),
      hit(
        "Problems with selling your home - delayed completion and lease options contracts",
        "House sale delayed completion",
        70,
        "Housing",
      ),
      hit(
        "Repudiatory Breach of Contract: How to Terminate Contracts Under Common Law",
        "Wills and probate contract ending",
        65,
        "Wills",
      ),
      hit(
        "Job offer withdrawn before start date",
        "Employment contract offer withdrawn recruitment",
        80,
        "Employment",
      ),
      hit(
        "Unfair dismissal and ACAS early conciliation",
        "Employment tribunal ACAS early conciliation",
        75,
        "Employment",
      ),
    ];
    const kept = filterRelevantHits(hits, [STORY, "employment"], { matterType: "employment" });
    const titles = kept.map((h) => h.title);
    assert.ok(!titles.some((t) => /covid|cancelled flight|selling your home|repudiatory/i.test(t)));
    assert.ok(titles.some((t) => /job offer withdrawn|acas|employment/i.test(t)));
  });

  test("free services surface ACAS, union/professional body, and legal expenses; not KIND or Rachel's Voice", () => {
    const services = freeServicesForKind("employment", STORY, "england");
    const names = services.map((s) => s.name);
    assert.ok(names.some((n) => /acas/i.test(n)), `ACAS missing in ${names.join(", ")}`);
    assert.ok(
      names.some((n) => /union|professional body/i.test(n)),
      `union/professional body missing in ${names.join(", ")}`,
    );
    assert.ok(
      names.some((n) => /legal expenses/i.test(n)),
      `legal expenses missing in ${names.join(", ")}`,
    );
    assert.ok(!names.some((n) => /\bkind\b/i.test(n)), "KIND should not appear");
    assert.ok(!names.some((n) => /rachel/i.test(n)), "Rachel's Voice should not appear");
    assert.ok(!names.some((n) => /insolvenc/i.test(n)), "company insolvency should not appear");
  });

  test("matchFreeServices pins ACAS and drops Rachel's Voice for employment", () => {
    assert.equal(
      isCitizensAdviceLead("ACAS helpline", "https://www.acas.org.uk/contact-us"),
      false,
      "acas.org.uk must not be treated as Citizens Advice",
    );
    const session = {
      rawInputs: [STORY],
      events: [],
      whatHappened: STORY,
      howCaused: "",
      goal: "ask employer to reconsider recruitment",
      parties: [],
      documents: [],
      matterType: "employment",
      jurisdiction: "england_wales",
      locationHint: "",
      mode: "pathfinder",
      searchMode: "focused",
      penumbraAcknowledged: false,
      softFlags: [],
      safetyRisk: false,
      answeredPromptIds: [],
      taxonomySlug: null,
      authorityAnswers: [],
    };
    const hits = matchFreeServices(session as never, 10);
    const titles = hits.map((h) => h.title);
    assert.ok(titles.some((t) => /acas/i.test(t)), `ACAS missing in ${titles.join(", ")}`);
    assert.ok(!titles.some((t) => /rachel/i.test(t)), `Rachel's Voice leaked: ${titles.join(", ")}`);
  });

  test("answering yes with the refusal email updates documents.have and clears formal notice unknown", () => {
    const routing = {
      needsFreeAdvice: true,
      needsMediator: false,
      needsSolicitor: true,
      urgency: "standard" as const,
      reasons: ["Job offer withdrawn before start"],
    };
    const prior = buildNeutralCaseSummary({
      story: STORY,
      area: "employment",
      nation: "england",
      facts: { matterType: "employment", documentsHeld: ["Offer letter"] },
      routing,
      modelSummary: {
        headline: "Pilot job offer withdrawn",
        category: { area: "employment", subtype: "job offer withdrawn", nation: "England" },
        parties: [{ role: "Pilot" }, { role: "Airline" }],
        keyFacts: ["Offer letter signed", "Had not started"],
        timeline: [],
        documents: { have: ["Offer letter"], missing: ["Formal termination notice"] },
        unknowns: ["formal termination notice", "Whether internal appeal exists"],
        userGoal: "Challenge the withdrawal",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice", "solicitor"],
      },
    });

    const latest =
      "Yes. He received this formal email: the necessary approvals required for your employment have not been granted. In accordance with section 13 of your offer letter, we are unable to proceed with your recruitment.";
    const next = buildNeutralCaseSummary({
      story: `${STORY}\n${latest}`,
      area: "employment",
      nation: "england",
      facts: { matterType: "employment", documentsHeld: ["Offer letter"] },
      routing,
      priorSummary: prior,
      priorAssistantTexts: ["Has he received any formal notice?"],
      latestMessage: latest,
      modelSummary: {
        headline: "Pilot job offer withdrawn",
        category: { area: "employment", subtype: "job offer withdrawn", nation: "England" },
        parties: [{ role: "Pilot" }, { role: "Airline" }],
        keyFacts: ["Formal refusal email received"],
        timeline: [],
        documents: { have: ["Offer letter"], missing: ["Formal termination notice"] },
        unknowns: ["formal termination notice"],
        userGoal: "Challenge the withdrawal",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice", "solicitor"],
      },
    });

    assert.ok(
      next.documents.have.some((d) => /formal|refusal|notice|email/i.test(d)),
      `expected formal notice in have, got ${next.documents.have.join(", ")}`,
    );
    assert.ok(
      !next.documents.missing.some((d) => /formal|termination\s+notice/i.test(d)),
      `formal notice still missing: ${next.documents.missing.join(", ")}`,
    );
    assert.ok(
      !next.unknowns.some((u) => /formal\s+termination\s+notice/i.test(u)),
      `formal notice still unknown: ${next.unknowns.join(", ")}`,
    );
  });

  test("options ask is recognized and schema still accepts a practical options turn", () => {
    assert.match(OPTIONS_ASK, /options?|reconsider|appeal|mediat|claim/i);
    const parsed = TurnResponseSchema.safeParse({
      reply:
        "Afzal can ask Qatar Airways to reconsider, use any internal appeal, and speak to ACAS or a union such as BALPA if he is a member. Mediation or a solicitor claim may follow. This is guidance, not legal advice.",
      updatedFacts: {
        matterType: "employment",
        documentsHeld: ["Offer letter", "Formal refusal email"],
        employmentType: "offer accepted, not started",
      },
      checklist: [
        "Ask Qatar Airways in writing to reconsider the decision",
        "Check BALPA or another pilot union for member legal help",
        "Check home or car legal expenses insurance before paying privately",
        "Contact ACAS for free workplace guidance",
      ],
      helpRouting: {
        needsFreeAdvice: true,
        needsMediator: true,
        needsSolicitor: true,
        urgency: "standard",
        reasons: ["Job offer withdrawn; contract dispute"],
      },
      caseSummary: {
        headline: "Pilot job offer withdrawn after temporary flying work",
        category: { area: "employment", subtype: "job offer withdrawn", nation: "England" },
        parties: [{ role: "Pilot" }, { role: "Airline" }],
        keyFacts: ["Offer letter signed", "Formal refusal email citing section 13"],
        timeline: [],
        documents: { have: ["Offer letter", "Formal refusal email"], missing: [] },
        unknowns: ["Whether he has BALPA membership or legal expenses cover"],
        userGoal: "Reconsider or challenge the withdrawal",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice", "mediator", "solicitor"],
      },
      confidence: "high",
      shouldResearch: false,
      shouldFindHelp: true,
    });
    assert.ok(parsed.success);
    if (parsed.success) {
      assert.match(parsed.data.reply, /reconsider|BALPA|ACAS|union|legal expenses/i);
      assert.ok(parsed.data.checklist?.some((c) => /BALPA|union|professional/i.test(c)));
      assert.ok(parsed.data.checklist?.some((c) => /legal expenses|ACAS|reconsider/i.test(c)));
    }
  });

  test("/asktheshaman redirect is configured", () => {
    const config = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");
    assert.match(config, /source:\s*"\/asktheshaman"/);
    assert.match(config, /destination:\s*"\/ask-the-shaman"/);
  });
});
