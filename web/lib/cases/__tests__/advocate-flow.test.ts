/**
 * Tests for advocate mode conversation flow and fact extraction
 * Run with: npm test or tsx --test lib/cases/__tests__/advocate-flow.test.ts
 */

import type { CaseFacts, AdvocateSource } from "../advocate-types";
import { extractFactsFromState } from "../advocate-flow";
import type { FlowState, FlowMessage } from "../flow";

// Node.js built-in test runner (no @jest/globals needed)
import { describe, test } from "node:test";
import assert from "node:assert";

describe("advocate-flow", () => {
  describe("extractFactsFromState", () => {
    test("extracts matter type from state", () => {
      const state: FlowState = {
        phase: "collect_story",
        messages: [],
        answers: { disputeKind: "housing" },
        disputeKind: "housing",
        disputeQIndex: 0,
        legalAidQIndex: 0,
        ucRightsQIndex: 0,
        fundingKnowledge: null,
        fundingPreference: null,
        fundingNotes: "",
        title: "",
        summary: "",
        actionPlan: null,
        optionsExplanation: null,
        inputHint: "",
      };

      const facts = extractFactsFromState(state);
      assert.strictEqual(facts.matterType, "housing");
    });

    test("extracts location from solicitorLocation", () => {
      const state: FlowState = {
        phase: "collect_story",
        messages: [],
        answers: {
          solicitorLocation: "Tunbridge Wells",
        },
        disputeKind: null,
        disputeQIndex: 0,
        legalAidQIndex: 0,
        ucRightsQIndex: 0,
        fundingKnowledge: null,
        fundingPreference: null,
        fundingNotes: "",
        title: "",
        summary: "",
        actionPlan: null,
        optionsExplanation: null,
        inputHint: "",
      };

      const facts = extractFactsFromState(state);
      assert.strictEqual(facts.location, "Tunbridge Wells");
    });

    test("preserves existing caseFacts", () => {
      const existingFacts: CaseFacts = {
        amounts: ["£1,200 deposit"],
        dates: ["moved out six weeks ago"],
        documentsHeld: ["tenancy agreement"],
        missing: ["deposit protection certificate"],
      };

      const state: FlowState = {
        phase: "collect_story",
        messages: [],
        answers: {
          caseFacts: existingFacts,
        },
        disputeKind: null,
        disputeQIndex: 0,
        legalAidQIndex: 0,
        ucRightsQIndex: 0,
        fundingKnowledge: null,
        fundingPreference: null,
        fundingNotes: "",
        title: "",
        summary: "",
        actionPlan: null,
        optionsExplanation: null,
        inputHint: "",
      };

      const facts = extractFactsFromState(state);
      assert.deepStrictEqual(facts.amounts, ["£1,200 deposit"]);
      assert.deepStrictEqual(facts.dates, ["moved out six weeks ago"]);
      assert.deepStrictEqual(facts.documentsHeld, ["tenancy agreement"]);
      assert.deepStrictEqual(facts.missing, ["deposit protection certificate"]);
    });

    test("extracts goal from story when present", () => {
      const state: FlowState = {
        phase: "collect_story",
        messages: [],
        answers: {
          disputeStory: "My landlord kept my deposit. I want to get it back and also claim compensation.",
        },
        disputeKind: null,
        disputeQIndex: 0,
        legalAidQIndex: 0,
        ucRightsQIndex: 0,
        fundingKnowledge: null,
        fundingPreference: null,
        fundingNotes: "",
        title: "",
        summary: "My landlord kept my deposit. I want to get it back.",
        actionPlan: null,
        optionsExplanation: null,
        inputHint: "",
      };

      const facts = extractFactsFromState(state);
      assert.ok(facts.goal?.includes("get it back"));
    });
  });

  describe("fact merge behavior", () => {
    test("new facts merge with existing facts", () => {
      const existing: CaseFacts = {
        amounts: ["£1,200"],
        matterType: "housing",
      };

      const updated: CaseFacts = {
        ...existing,
        dates: ["moved out 6 weeks ago"],
        location: "Tunbridge Wells",
      };

      assert.deepStrictEqual(updated.amounts, ["£1,200"]);
      assert.strictEqual(updated.matterType, "housing");
      assert.deepStrictEqual(updated.dates, ["moved out 6 weeks ago"]);
      assert.strictEqual(updated.location, "Tunbridge Wells");
    });

    test("new facts override existing ones", () => {
      const existing: CaseFacts = {
        goal: "get deposit back",
        amounts: ["£1,000"],
      };

      const updated: CaseFacts = {
        ...existing,
        goal: "get deposit back and claim compensation",
        amounts: ["£1,200 deposit", "£500 advance rent"],
      };

      assert.strictEqual(updated.goal, "get deposit back and claim compensation");
      assert.deepStrictEqual(updated.amounts, ["£1,200 deposit", "£500 advance rent"]);
    });
  });

  describe("sources in flow messages", () => {
    test("message can include sources array", () => {
      const sources: AdvocateSource[] = [
        { title: "Deposit Protection Guide", url: "https://legalshaman.com/ask-the-shaman/wiki/deposit-protection" },
        { title: "Getting Your Deposit Back", url: "https://legalshaman.com/ask-the-shaman/wiki/getting-deposit-back" },
      ];

      const message: FlowMessage = {
        id: "test-msg-1",
        role: "shaman",
        text: "According to the deposit protection guidance, landlords must protect AST deposits within 30 days.",
        sources,
      };

      assert.strictEqual(message.sources?.length, 2);
      assert.strictEqual(message.sources?.[0]?.title, "Deposit Protection Guide");
      assert.ok(message.sources?.[0]?.url.includes("/ask-the-shaman/wiki/"));
    });

    test("message can omit sources when none available", () => {
      const message: FlowMessage = {
        id: "test-msg-2",
        role: "shaman",
        text: "Could you tell me more about that?",
      };

      assert.strictEqual(message.sources, undefined);
    });

    test("user messages do not include sources", () => {
      const message: FlowMessage = {
        id: "test-msg-3",
        role: "you",
        text: "My landlord kept my deposit.",
      };

      assert.strictEqual(message.role, "you");
      assert.strictEqual(message.sources, undefined);
    });
  });
});
