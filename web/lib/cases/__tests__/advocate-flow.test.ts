/**
 * Tests for advocate mode conversation flow and fact extraction
 */

import { describe, test, expect } from "@jest/globals";
import type { CaseFacts } from "../advocate-types";
import { extractFactsFromState } from "../advocate-flow";
import type { FlowState } from "../flow";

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
      expect(facts.matterType).toBe("housing");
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
      expect(facts.location).toBe("Tunbridge Wells");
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
      expect(facts.amounts).toEqual(["£1,200 deposit"]);
      expect(facts.dates).toEqual(["moved out six weeks ago"]);
      expect(facts.documentsHeld).toEqual(["tenancy agreement"]);
      expect(facts.missing).toEqual(["deposit protection certificate"]);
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
      expect(facts.goal).toContain("get it back");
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

      expect(updated.amounts).toEqual(["£1,200"]);
      expect(updated.matterType).toBe("housing");
      expect(updated.dates).toEqual(["moved out 6 weeks ago"]);
      expect(updated.location).toBe("Tunbridge Wells");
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

      expect(updated.goal).toBe("get deposit back and claim compensation");
      expect(updated.amounts).toEqual(["£1,200 deposit", "£500 advance rent"]);
    });
  });
});
