import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCarersCategories, detectCarersRegion } from "@/lib/signpost/carers-categories";
import { listCarersDrafts, getCarersDraftBySlug, assertCarersDraftFilesPresent } from "@/lib/carers/drafts";
import {
  carersHubPublic,
  carersPreviewQueryAllowed,
  carersVisibleFor,
} from "@/lib/carers/visibility";

describe("detectCarersRegion", () => {
  it("honours region=dorset", () => {
    assert.equal(detectCarersRegion({ region: "dorset" }), "dorset");
  });

  it("detects DT postcodes as Dorset Council", () => {
    assert.equal(detectCarersRegion({ location: "DT1 1AA" }), "dorset");
  });

  it("detects BCP place names and BH postcodes", () => {
    assert.equal(detectCarersRegion({ location: "Bournemouth" }), "bcp");
    assert.equal(detectCarersRegion({ location: "BH1 1AA" }), "bcp");
  });

  it("defaults to national", () => {
    assert.equal(detectCarersRegion({ location: "Leeds" }), "national");
  });
});

describe("buildCarersCategories", () => {
  it("puts Help and Care first for Dorset", () => {
    const categories = buildCarersCategories("dorset");
    assert.equal(categories[0]?.slug, "dorset-council-area");
    assert.match(categories[0]?.links[0]?.label ?? "", /Help and Care|Dorset Carer Service/i);
    assert.match(categories[0]?.links[0]?.note ?? "", /0303 303 0153/);
  });

  it("has no find-a-lawyer or stripe wording in carers categories", () => {
    const blob = JSON.stringify(buildCarersCategories("dorset")).toLowerCase();
    assert.equal(blob.includes("find a lawyer"), false);
    assert.equal(blob.includes("stripe"), false);
    assert.equal(blob.includes("case manager"), false);
  });
});

describe("carers drafts", () => {
  it("indexes six draft guides with files on disk", () => {
    const drafts = listCarersDrafts();
    assert.equal(drafts.length, 6);
    assert.deepEqual(assertCarersDraftFilesPresent(), []);
    const first = getCarersDraftBySlug("carers-allowance-and-benefits");
    assert.ok(first);
    assert.match(first!.summaryBody, /86\.45/);
    assert.ok(first!.sources.length >= 3);
  });
});

describe("carers visibility", () => {
  it("allows preview query values", () => {
    assert.equal(carersPreviewQueryAllowed("1"), true);
    assert.equal(carersPreviewQueryAllowed("true"), true);
    assert.equal(carersPreviewQueryAllowed(""), false);
  });

  it("respects public flag and preview emails", () => {
    const prevPublic = process.env.CARERS_HUB_PUBLIC;
    const prevEmails = process.env.CARERS_PREVIEW_EMAILS;
    try {
      process.env.CARERS_HUB_PUBLIC = "true";
      assert.equal(carersHubPublic(), true);
      process.env.CARERS_HUB_PUBLIC = "false";
      process.env.CARERS_PREVIEW_EMAILS = "demo@example.com";
      assert.equal(carersVisibleFor("demo@example.com"), true);
      assert.equal(carersVisibleFor("other@example.com"), false);
    } finally {
      if (prevPublic === undefined) delete process.env.CARERS_HUB_PUBLIC;
      else process.env.CARERS_HUB_PUBLIC = prevPublic;
      if (prevEmails === undefined) delete process.env.CARERS_PREVIEW_EMAILS;
      else process.env.CARERS_PREVIEW_EMAILS = prevEmails;
    }
  });
});
