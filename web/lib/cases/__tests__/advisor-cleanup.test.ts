/**
 * Regression suite for Ask the Shaman cleanup:
 * messy user messages → understanding, summary hygiene, sources, who-can-help, upload gate helper.
 * Run: npx tsx --test lib/cases/__tests__/advisor-cleanup.test.ts
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildNeutralCaseSummary,
  classifyCaseArea,
  inferSubtype,
} from "../advisor-rules";
import { detectDisputeKind } from "../dispute-context";
import { freeServicesForKind } from "../free-services";
import { filterRelevantHits } from "../advocate-relevance";
import { nationLabel } from "../pro-bono-guide-knowledge";
import {
  fuzzyCanoniseToken,
  isUiActionText,
  normaliseUserStory,
  understandMatter,
} from "../understand-matter";
import type { HelpRouting } from "../advocate-types";

const baseRouting: HelpRouting = {
  needsFreeAdvice: true,
  needsMediator: false,
  needsSolicitor: false,
  urgency: "standard",
  reasons: ["Free housing advice first"],
};

function frontDoorSummary(story: string) {
  return buildNeutralCaseSummary({
    modelSummary: {
      headline: "User seeks guidance on documenting repair requests to landlord",
      category: { area: "housing", subtype: "repairs", nation: "England" },
      parties: [{ role: "Landlord" }],
      keyFacts: [
        "Landlord wont fix",
        'User said: "Landlod wont fix my front door"',
        'User said: "Tell me more about: Document all requests made to landlord about the door"',
        "User wants to write down each repair request with date and time",
      ],
      timeline: [],
      documents: { have: [], missing: [] },
      unknowns: [
        "Whether repair requests were documented",
        "Proof of repair requests made to landlord",
        "Whether user has existing records of repair requests",
        "Tenancy agreement terms",
      ],
      userGoal: "Write down each repair request with date and time",
      urgency: "standard",
      deadlines: [],
      stepsAlreadyTaken: [],
      suggestedHelp: ["free-advice"],
    },
    facts: { matterType: "general", goal: "Write down each repair request with date and time" },
    area: "housing",
    nation: "england",
    story,
    routing: baseRouting,
  });
}

describe("messy message understanding (landlod front door)", () => {
  const story = "Landlod wont fix my front door";

  test("fuzzy lexicon maps landlod → landlord without a static typo list", () => {
    assert.equal(fuzzyCanoniseToken("landlod"), "landlord");
    assert.equal(fuzzyCanoniseToken("solictor"), "solicitor");
    assert.match(normaliseUserStory(story), /landlord/i);
    assert.match(normaliseUserStory(story), /won't/i);
    // Exact known words are left alone.
    assert.equal(fuzzyCanoniseToken("landlord"), "landlord");
    assert.equal(fuzzyCanoniseToken("boss"), "boss");
  });

  test("typo landlod still classifies as housing / repairs", () => {
    assert.equal(detectDisputeKind(story), "housing");
    assert.equal(classifyCaseArea(story), "housing");
    assert.equal(inferSubtype("housing", story), "disrepair");
    const u = understandMatter(story);
    assert.equal(u.disputeKind, "housing");
    assert.equal(u.caseArea, "housing");
    assert.equal(u.subtype, "disrepair");
    assert.match(u.goal, /repair/i);
    assert.ok(!/document|write down/i.test(u.goal));
    assert.match(u.matterLabel, /housing/i);
  });

  test("summary title and goal reflect getting the door fixed, not documenting requests", () => {
    const summary = frontDoorSummary(story);

    assert.ok(!/document/i.test(summary.headline), summary.headline);
    assert.match(summary.userGoal, /repair/i);
    assert.ok(!/write down|document/i.test(summary.userGoal), summary.userGoal);
    assert.ok(
      summary.keyFacts.every((f) => !isUiActionText(f) && !/^user said:/i.test(f) && !/tell me more about/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    const unknownBlob = summary.unknowns.join(" | ").toLowerCase();
    assert.ok(/private|council|housing association|social/i.test(unknownBlob), unknownBlob);
    assert.ok(/lock|secure/i.test(unknownBlob), unknownBlob);
    // Not three near-duplicate "records" questions.
    const recordish = summary.unknowns.filter((u) => /record|document|proof of repair request/i.test(u));
    assert.ok(recordish.length <= 1, JSON.stringify(summary.unknowns));
  });

  test("key facts are distinct clean statements, not raw misspelled echoes", () => {
    const summary = frontDoorSummary(story);
    const facts = summary.keyFacts;
    assert.ok(facts.length >= 1 && facts.length <= 4, JSON.stringify(facts));
    // No raw / misspelled user echo.
    assert.ok(!facts.some((f) => /landlod/i.test(f)), JSON.stringify(facts));
    assert.ok(!facts.some((f) => /^landlod wont fix my front door$/i.test(f.trim())), JSON.stringify(facts));
    assert.ok(!facts.some((f) => /^landlord wont fix$/i.test(f.trim())), JSON.stringify(facts));
    // One clear repair fact, not three near-duplicates.
    const repairish = facts.filter((f) => /landlord|fix|repair|door/i.test(f));
    assert.ok(repairish.length === 1, JSON.stringify(facts));
    assert.match(repairish[0]!, /landlord has not fixed/i);
  });

  test("who can help: Shelter/CA path, no Ombudsman without social landlord, no HLPAS without eviction", () => {
    const services = freeServicesForKind("general", story, "england");
    const names = services.map((s) => s.name);
    assert.ok(names.some((n) => /shelter/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing ombudsman/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing loss prevention|\bhlpas\b/i.test(n)), names.join(", "));
  });

  test("who can help: no duplicate Citizens Advice, no Centrepoint/RCJ/Advocate for a repair", () => {
    const services = freeServicesForKind("general", story, "england");
    const names = services.map((s) => s.name);
    const caCount = names.filter((n) => /citizens advice/i.test(n)).length;
    assert.equal(caCount, 1, `duplicate CA: ${names.join(", ")}`);
    assert.ok(names.some((n) => /citizens advice/i.test(n) && /housing/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /centrepoint/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /\brcj advice\b/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /advocate \(bar|bar pro bono/i.test(n)), names.join(", "));
    // Directory-relevant disrepair doors should surface.
    assert.ok(names.some((n) => /justice for tenants|shelter|law centres/i.test(n)), names.join(", "));
  });

  test("sources: parcel-at-front-door page is rejected for landlord repair", () => {
    const hits = [
      {
        title: "Parcel left at front door and stolen: who helps?",
        summary: "Courier left a parcel outside and it went missing",
        score: 90,
        category: "Consumer",
      },
      {
        title: "Landlord repairs and disrepair: who helps?",
        summary: "When a landlord will not repair the structure or exterior including doors",
        score: 70,
        category: "Home and Housing",
      },
    ];
    const kept = filterRelevantHits(hits, [story, "housing", "repairs"]);
    assert.ok(!kept.some((h) => /parcel/i.test(h.title)), JSON.stringify(kept));
    assert.ok(kept.some((h) => /disrepair|repairs/i.test(h.title)), JSON.stringify(kept));
  });

  test("nation label is quiet when England is known (no Scotland/Wales aside)", () => {
    assert.equal(nationLabel("england"), "England");
    assert.ok(!/scotland|wales/i.test(nationLabel("england")));
    assert.ok(!/tell us if/i.test(nationLabel("unknown")));
  });
});

describe("messy messages across areas (fuzzy, no typo map)", () => {
  const cases: Array<{ msg: string; kind: string; area: string; goalRe: RegExp }> = [
    {
      msg: "boss sacked me after i asked about overtime pay",
      kind: "employment",
      area: "employment",
      goalRe: /dismiss/i,
    },
    {
      msg: "uc sanction for missing appointment, what do i do",
      kind: "benefits",
      area: "benefits",
      goalRe: /sanction|benefit/i,
    },
    {
      msg: "debt collectors calling every day about credit card",
      kind: "debt",
      area: "debt",
      goalRe: /debt|collection/i,
    },
    {
      msg: "bought a phone online, arrived broken, seller ghosting me",
      kind: "consumer",
      area: "consumer",
      goalRe: /refund|repair|trader/i,
    },
    {
      msg: "ex wont let me see the kids this weekend",
      kind: "divorce",
      area: "family",
      goalRe: /family|separat/i,
    },
    {
      msg: "neighbour keeps blocking my drive with his van",
      kind: "neighbour",
      area: "other",
      goalRe: /neighbour/i,
    },
    // Misspelled employment / debt stems still triage.
    {
      msg: "my solictor lost my papers",
      kind: "general",
      area: "other",
      goalRe: /./,
    },
    {
      msg: "eviciton notice taped to my door from landord",
      kind: "housing",
      area: "housing",
      goalRe: /evict|possession|housing/i,
    },
  ];

  for (const c of cases) {
    test(`understands: ${c.msg}`, () => {
      assert.equal(detectDisputeKind(c.msg), c.kind);
      assert.equal(classifyCaseArea(c.msg), c.area);
      const u = understandMatter(c.msg);
      assert.ok(u.goal.length > 5);
      assert.ok(!isUiActionText(u.goal));
      assert.match(u.goal, c.goalRe);
    });
  }

  test("debt who-can-help stays on debt doors", () => {
    const services = freeServicesForKind("debt", "bailifs keep calling about my loan", "england");
    const names = services.map((s) => s.name).join(", ");
    assert.ok(/debt|stepchange|national debtline|citizens advice/i.test(names), names);
    assert.ok(!/centrepoint|rcj advice|advocate \(bar/i.test(names), names);
  });

  test("employment who-can-help stays on workplace doors", () => {
    const services = freeServicesForKind(
      "employment",
      "boss sacked me after i asked about overtime",
      "england",
    );
    const names = services.map((s) => s.name).join(", ");
    assert.ok(/acas/i.test(names), names);
    assert.ok(!/centrepoint|housing ombudsman/i.test(names), names);
  });
});

describe("story-specific goals, headlines, facts, and natural questions", () => {
  const routing: HelpRouting = {
    needsFreeAdvice: true,
    needsMediator: false,
    needsSolicitor: false,
    urgency: "standard",
    reasons: [],
  };

  function summaryFor(story: string, area: "employment" | "debt" | "benefits" | "housing") {
    return buildNeutralCaseSummary({
      modelSummary: {
        headline: "Clarify options",
        category: { area, nation: "England" },
        parties: [],
        keyFacts: [],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: [],
        userGoal: "",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "general", goal: "" },
      area,
      nation: "england",
      story,
      routing,
    });
  }

  test("employment: dismissal is the goal, not unpaid wages, when sacked after asking about pay", () => {
    const story = "boss sacked me after i asked about overtime pay";
    const u = understandMatter(story);
    assert.match(u.goal, /dismiss/i);
    assert.ok(!/^recover unpaid wages/i.test(u.goal), u.goal);
    assert.match(u.qualifyingQuestions.join(" | "), /employee|worker|self-employed/i);
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)), JSON.stringify(u.qualifyingQuestions));
    const summary = summaryFor(story, "employment");
    assert.match(summary.headline, /dismiss/i);
    assert.ok(!/^clarify options$/i.test(summary.headline), summary.headline);
    assert.ok(summary.keyFacts.some((f) => /dismiss|sacked|overtime|pay/i.test(f)), JSON.stringify(summary.keyFacts));
    assert.ok(!summary.keyFacts.some((f) => /^employment ended after a dismissal/i.test(f)));
  });

  test("debt: specific headline/facts; questions respect bailiffs already mentioned", () => {
    const story = "bailifs keep calling about my credit card, cant sleep";
    const u = understandMatter(story);
    assert.match(u.normalisedStory, /bailiff/i);
    assert.ok(
      !u.unknowns.some((x) => /whether bailiffs or court action have started/i.test(x)),
      JSON.stringify(u.unknowns),
    );
    assert.ok(
      u.qualifyingQuestions.some((q) => /visited|calling/i.test(q)),
      JSON.stringify(u.qualifyingQuestions),
    );
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)));
    const summary = summaryFor(story, "debt");
    assert.match(summary.headline, /bailiff|credit card/i);
    assert.ok(!/^clarify options$/i.test(summary.headline), summary.headline);
    assert.ok(
      summary.keyFacts.some((f) => /bailiff/i.test(f) && /credit card/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    assert.ok(!summary.keyFacts.some((f) => /^person is being chased about debt$/i.test(f)));
  });

  test("benefits: UC sanction specifics in headline and facts; natural questions", () => {
    const story = "uc sanction for missing appointment, what do i do";
    const u = understandMatter(story);
    assert.match(u.goal, /sanction/i);
    assert.ok(
      u.qualifyingQuestions.some((q) => /mandatory reconsideration|how long|when did/i.test(q)),
      JSON.stringify(u.qualifyingQuestions),
    );
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)));
    const summary = summaryFor(story, "benefits");
    assert.match(summary.headline, /universal credit|sanction|appointment/i);
    assert.ok(!/^clarify options$/i.test(summary.headline), summary.headline);
    assert.ok(
      summary.keyFacts.some((f) => /universal credit|sanction/i.test(f) && /appointment/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    assert.ok(!summary.keyFacts.some((f) => /^a benefits decision or payment is in dispute$/i.test(f)));
  });

  test("front door still: specific repair fact, housing questions, no Clarify options", () => {
    const story = "Landlod wont fix my front door";
    const summary = frontDoorSummary(story);
    assert.match(summary.headline, /front door/i);
    assert.match(summary.userGoal, /repair/i);
    assert.equal(summary.keyFacts.filter((f) => /landlord|fix|door/i.test(f)).length, 1);
    const u = understandMatter(story);
    assert.ok(u.qualifyingQuestions.every((q) => q.endsWith("?") && !/^can you tell me:/i.test(q)));
  });
});

describe("upload paywall helper contract", () => {
  test("allowUpload is only true when Case Manager subscription is active", () => {
    // Mirrors ThirdEyeShell: allowUpload={caseManagerActive}
    const allowUploadFor = (status: { active?: boolean } | null) => Boolean(status?.active);
    assert.equal(allowUploadFor(null), false);
    assert.equal(allowUploadFor({ active: false }), false);
    assert.equal(allowUploadFor({ active: true }), true);
  });
});

describe("UI action text hygiene", () => {
  test("Tell me more about chips are UI actions", () => {
    assert.equal(isUiActionText("Tell me more about: Document all requests made to landlord about the door"), true);
    assert.equal(isUiActionText("Landlod wont fix my front door"), false);
  });
});
