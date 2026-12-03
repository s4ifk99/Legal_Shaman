/** Run with: npx tsx --test lib/cases/__tests__/advocate-schema.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import { TurnResponseSchema } from "../advocate-schema";

describe("TurnResponseSchema tolerance", () => {
  test("employmentType returned as an array (live 500 on self-harm turn) is accepted", () => {
    const r = TurnResponseSchema.safeParse({
      reply: "ok",
      updatedFacts: { employmentType: ["employee", "zero hours"], matterType: null, amounts: "£1,200" },
      confidence: "high",
      shouldResearch: false,
      shouldFindHelp: false,
    });
    assert.ok(r.success);
    if (r.success) {
      assert.strictEqual(r.data.updatedFacts.employmentType, "employee, zero hours");
      assert.strictEqual(r.data.updatedFacts.matterType, undefined);
      assert.deepStrictEqual(r.data.updatedFacts.amounts, ["£1,200"]);
    }
  });
  test("null / empty strings / missing flags default safely", () => {
    const r = TurnResponseSchema.safeParse({ reply: "ok", updatedFacts: null, nextQuestion: null, confidence: "bananas" });
    assert.ok(r.success);
    if (r.success) {
      assert.deepStrictEqual(r.data.updatedFacts, {});
      assert.strictEqual(r.data.confidence, "medium");
      assert.strictEqual(r.data.shouldResearch, false);
    }
  });
  test("empty reply is still rejected", () => {
    assert.strictEqual(TurnResponseSchema.safeParse({ reply: "", updatedFacts: {} }).success, false);
  });
});
