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

describe("messy message understanding (landlod front door)", () => {
  const story = "Landlod wont fix my front door";

  test("typo landlod still classifies as housing / repairs", () => {
    assert.match(normaliseUserStory(story), /landlord/i);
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
    const summary = buildNeutralCaseSummary({
      modelSummary: {
        headline: "User seeks guidance on documenting repair requests to landlord",
        category: { area: "housing", subtype: "repairs", nation: "England" },
        parties: [{ role: "Landlord" }],
        keyFacts: [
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

  test("who can help: Shelter/CA path, no Ombudsman without social landlord, no HLPAS without eviction", () => {
    const services = freeServicesForKind("general", story, "england");
    const names = services.map((s) => s.name);
    assert.ok(names.some((n) => /shelter/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing ombudsman/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing loss prevention|\bhlpas\b/i.test(n)), names.join(", "));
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

describe("messy messages across areas", () => {
  const cases: Array<{ msg: string; kind: string; area: string }> = [
    { msg: "boss sacked me after i asked about overtime pay", kind: "employment", area: "employment" },
    { msg: "uc sanction for missing appointment, what do i do", kind: "benefits", area: "benefits" },
    { msg: "debt collectors calling every day about credit card", kind: "debt", area: "debt" },
    { msg: "bought a phone online, arrived broken, seller ghosting me", kind: "consumer", area: "consumer" },
    { msg: "ex wont let me see the kids this weekend", kind: "divorce", area: "family" },
    { msg: "neighbour keeps blocking my drive with his van", kind: "neighbour", area: "other" },
  ];

  for (const c of cases) {
    test(`understands: ${c.msg}`, () => {
      assert.equal(detectDisputeKind(c.msg), c.kind);
      assert.equal(classifyCaseArea(c.msg), c.area);
      const u = understandMatter(c.msg);
      assert.ok(u.goal.length > 5);
      assert.ok(!isUiActionText(u.goal));
    });
  }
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
