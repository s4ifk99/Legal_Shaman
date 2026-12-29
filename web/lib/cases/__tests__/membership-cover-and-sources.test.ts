/**
 * Membership/cover routes and issue-focused sources across problem areas.
 * Run via: npm run test:advisor
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { detectDisputeKind } from "../dispute-context";
import { filterRelevantHits, issueFocusedSearchQuery } from "../advocate-relevance";
import { freeServicesForKind } from "../free-services";
import {
  membershipCoverRelevant,
  membershipCoverServices,
  withMembershipCoverDoors,
} from "../membership-cover";
import { TurnResponseSchema } from "../advocate-schema";

const hit = (title: string, summary: string, score: number, category = "") => ({
  title,
  summary,
  score,
  category,
});

function namesFor(kind: Parameters<typeof freeServicesForKind>[0], story: string) {
  return freeServicesForKind(kind, story, "england").map((s) => s.name);
}

describe("membership and cover routes across areas", () => {
  test("housing disrepair surfaces LEI, union/professional body, and bank/employer helpline", () => {
    const story =
      "My landlord will not fix mould and damp after three months of complaints. The flat is a health risk and I want repairs done.";
    assert.equal(detectDisputeKind(story), "housing");
    assert.equal(membershipCoverRelevant({ kind: "housing", story }), true);
    const names = namesFor("housing", story);
    assert.ok(names.some((n) => /legal expenses/i.test(n)), `LEI missing: ${names.join(", ")}`);
    assert.ok(names.some((n) => /union|professional body/i.test(n)), `union missing: ${names.join(", ")}`);
    assert.ok(names.some((n) => /bank|credit-card|employer|helpline/i.test(n)), `bank/employer helpline missing: ${names.join(", ")}`);
    assert.ok(names.some((n) => /shelter/i.test(n)), `Shelter missing: ${names.join(", ")}`);
  });

  test("consumer car dispute surfaces motor/home LEI routes", () => {
    const story =
      "I bought a used car that keeps breaking down. The dealer refuses a refund under the Consumer Rights Act and I want my money back.";
    assert.equal(detectDisputeKind(story), "consumer");
    const names = namesFor("consumer", story);
    assert.ok(names.some((n) => /legal expenses/i.test(n)), `LEI missing: ${names.join(", ")}`);
    assert.ok(names.some((n) => /union|professional body/i.test(n)));
    assert.ok(names.some((n) => /bank|credit-card|employer|helpline/i.test(n)));
  });

  test("nurse employment issue surfaces membership cover (sector body left to advisor inference)", () => {
    const story =
      "I am a nurse. My employer at an NHS trust dismissed me after I raised staffing concerns. I have not contacted a union yet.";
    assert.equal(detectDisputeKind(story), "employment");
    const names = namesFor("employment", story);
    assert.ok(names.some((n) => /acas/i.test(n)));
    assert.ok(names.some((n) => /union|professional body/i.test(n)));
    assert.ok(names.some((n) => /legal expenses/i.test(n)));
    // No hard-coded RCN door — advisor names the body from occupation.
    assert.ok(!names.some((n) => /\brcn\b|royal college of nursing/i.test(n)));

    const parsed = TurnResponseSchema.safeParse({
      reply:
        "Sorry this happened at work. Practical options include ACAS Early Conciliation, checking RCN or another nursing union for member legal help, and legal expenses on home or car policies. This is guidance, not legal advice.",
      updatedFacts: { matterType: "employment", employmentType: "nurse" },
      checklist: [
        "Contact ACAS about Early Conciliation",
        "Check RCN or nursing union membership for legal help",
        "Check home or car legal expenses insurance",
      ],
      helpRouting: {
        needsFreeAdvice: true,
        needsMediator: false,
        needsSolicitor: true,
        urgency: "standard",
        reasons: ["Dismissal after raising concerns"],
      },
      caseSummary: {
        headline: "Nurse dismissed after raising staffing concerns",
        category: { area: "employment", subtype: "dismissal", nation: "England" },
        parties: [{ role: "Nurse" }, { role: "NHS trust" }],
        keyFacts: ["Dismissed after raising staffing concerns"],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: ["Whether RCN membership is active"],
        userGoal: "Challenge the dismissal",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice", "solicitor"],
      },
      confidence: "high",
      shouldResearch: false,
      shouldFindHelp: true,
    });
    assert.ok(parsed.success);
    if (parsed.success) {
      assert.match(parsed.data.reply, /RCN|nursing union|ACAS/i);
      assert.ok(parsed.data.checklist?.some((c) => /RCN|union|nursing/i.test(c)));
    }
  });

  test("criminal custody emergency does not surface membership or LEI doors", () => {
    const story =
      "I was arrested last night and I am still at the police station. I need a duty solicitor urgently.";
    assert.equal(membershipCoverRelevant({ kind: "general", story, area: "crime" }), false);
    const names = namesFor("general", story);
    assert.ok(!names.some((n) => /legal expenses/i.test(n)), `LEI should be skipped: ${names.join(", ")}`);
    assert.ok(!names.some((n) => /union|professional body/i.test(n)), `union should be skipped: ${names.join(", ")}`);
    assert.ok(!names.some((n) => /bank|credit-card|helpline/i.test(n)));
  });

  test("pure asylum/immigration does not surface membership cover", () => {
    const story =
      "My asylum claim was refused by the Home Office and I need help with an appeal against deportation.";
    assert.equal(membershipCoverRelevant({ kind: "general", story, area: "immigration" }), false);
    const wrapped = withMembershipCoverDoors(
      [{ id: "x", name: "Placeholder", blurb: "x" }],
      { kind: "general", story, area: "immigration" },
      5,
    );
    assert.ok(!wrapped.some((s) => /legal expenses|union|helpline/i.test(s.name)));
  });

  test("membershipCoverServices exposes three generic doors without named sector bodies", () => {
    const doors = membershipCoverServices();
    assert.equal(doors.length, 3);
    assert.ok(doors.every((d) => !/\bbalpa\b|\brcn\b|\bnuj\b|\bbma\b/i.test(d.name + d.blurb)));
  });
});

describe("issue-focused sources across areas", () => {
  test("housing disrepair keeps housing pages and drops flight-refund / wills noise", () => {
    const story =
      "Landlord ignores mould and damp complaints; I need repairs and may claim for disrepair.";
    const query = issueFocusedSearchQuery(story, "housing");
    assert.match(query, /hous|disrep|mould|damp|landlo|repair/i);

    const kept = filterRelevantHits(
      [
        hit("Get a cancelled flight refund from Qatar Airways during Covid", "flight refund", 90, "Consumer"),
        hit("Repudiatory Breach of Contract under Wills law", "wills estate", 70, "Wills"),
        hit("Housing disrepair and mould: what landlords must fix", "landlord mould damp repairs", 85, "Housing"),
        hit("Section 21 eviction after mould complaint", "eviction housing tenancy", 80, "Housing"),
      ],
      [story, "housing"],
      { matterType: "housing" },
    );
    const titles = kept.map((h) => h.title);
    assert.ok(!titles.some((t) => /covid|flight|wills|repudiatory/i.test(t)));
    assert.ok(titles.some((t) => /disrepair|mould|section 21/i.test(t)));
  });

  test("consumer car dispute keeps consumer pages and drops employment/housing", () => {
    const story = "Dealer sold me a faulty car and refuses a refund under consumer rights.";
    const kept = filterRelevantHits(
      [
        hit("Job offer withdrawn before start date", "employment recruitment", 88, "Employment"),
        hit("Landlord deposit not returned", "housing deposit", 86, "Housing"),
        hit("Faulty goods refunds under the Consumer Rights Act", "consumer refund trader faulty", 90, "Consumer"),
        hit("Car finance and Consumer Rights Act remedies", "car finance consumer refund", 82, "Consumer"),
      ],
      [story, "consumer"],
      { matterType: "consumer" },
    );
    const titles = kept.map((h) => h.title);
    assert.ok(!titles.some((t) => /job offer|landlord deposit/i.test(t)));
    assert.ok(titles.some((t) => /faulty|consumer|car finance/i.test(t)));
  });

  test("employment still drops cross-domain brand keyword pages", () => {
    const story = "Nurse job offer withdrawn after temporary agency work; employer cited conflict policy.";
    const kept = filterRelevantHits(
      [
        hit("Get a cancelled flight refund during Covid", "flight refund", 90, "Consumer"),
        hit("Problems with selling your home", "house sale", 70, "Housing"),
        hit(
          "Job offer withdrawn and workplace conflict of interest",
          "employment offer withdrawn conflict policy",
          80,
          "Employment",
        ),
      ],
      [story, "employment"],
      { matterType: "employment" },
    );
    assert.deepEqual(
      kept.map((h) => h.title),
      ["Job offer withdrawn and workplace conflict of interest"],
    );
  });
});
