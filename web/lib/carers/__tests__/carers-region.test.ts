import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCarersCategories, detectCarersRegion } from "@/lib/signpost/carers-categories";
import { listCarersDrafts, getCarersDraftBySlug, assertCarersDraftFilesPresent } from "@/lib/carers/drafts";
import {
  carersHubPublic,
  carersPreviewQueryAllowed,
  carersVisibleFor,
} from "@/lib/carers/visibility";
import { wikiDirForMatter } from "@/lib/blog-drafts/local-queue";

describe("detectCarersRegion", () => {
  it("honours region=dorset", () => {
    assert.equal(detectCarersRegion({ region: "dorset" }), "dorset");
  });

  it("detects DT postcodes and Dorset towns as Dorset Council", () => {
    assert.equal(detectCarersRegion({ location: "DT1 1AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Dorchester" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Weymouth" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Wareham" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Swanage" }), "dorset");
  });

  it("routes Dorset Council BH districts (not all BH to BCP)", () => {
    assert.equal(detectCarersRegion({ location: "BH20 4AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH19 1AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH16 5AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH22 9AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH31 6AA" }), "dorset");
  });

  it("detects BCP place names and BCP BH districts", () => {
    assert.equal(detectCarersRegion({ location: "Bournemouth" }), "bcp");
    assert.equal(detectCarersRegion({ location: "Poole" }), "bcp");
    assert.equal(detectCarersRegion({ location: "BH1 1AA" }), "bcp");
    assert.equal(detectCarersRegion({ location: "BH15 1AA" }), "bcp");
  });

  it("marks ambiguous BH districts that span councils", () => {
    assert.equal(detectCarersRegion({ location: "BH21 1AA" }), "ambiguous");
    assert.equal(detectCarersRegion({ location: "BH23 1AA" }), "ambiguous");
    assert.equal(detectCarersRegion({ location: "BH24 1AA" }), "ambiguous");
  });

  it("defaults to national outside Dorset / BCP", () => {
    assert.equal(detectCarersRegion({ location: "Leeds" }), "national");
    assert.equal(detectCarersRegion({ location: "BH25 1AA" }), "national");
  });
});

describe("buildCarersCategories", () => {
  it("puts Help & Care first for Dorset", () => {
    const categories = buildCarersCategories("dorset");
    assert.equal(categories[0]?.slug, "dorset-council-area");
    assert.match(categories[0]?.links[0]?.label ?? "", /Help & Care|Dorset Carer Service/i);
    assert.match(categories[0]?.links[0]?.note ?? "", /0303 303 0153/);
  });

  it("shows both local services when region is ambiguous", () => {
    const categories = buildCarersCategories("ambiguous");
    assert.equal(categories[0]?.slug, "local-authority-check");
    const blob = JSON.stringify(categories);
    assert.match(blob, /Help & Care/);
    assert.match(blob, /BCP Carer Support/);
  });

  it("has no find-a-lawyer or stripe wording in carers categories", () => {
    const blob = JSON.stringify(buildCarersCategories("dorset")).toLowerCase();
    assert.equal(blob.includes("find a lawyer"), false);
    assert.equal(blob.includes("stripe"), false);
    assert.equal(blob.includes("case manager"), false);
  });
});

describe("carers drafts", () => {
  it("indexes six draft guides with files on disk and Checked on notes", () => {
    const drafts = listCarersDrafts();
    assert.equal(drafts.length, 6);
    assert.deepEqual(assertCarersDraftFilesPresent(), []);
    const first = getCarersDraftBySlug("carers-allowance-and-benefits");
    assert.ok(first);
    assert.match(first!.summaryBody, /86\.45/);
    assert.ok(first!.sources.length >= 3);
    assert.ok(first!.checkedOn.length >= 1, "expected Checked on content");
    assert.match(first!.markdown, /Checked on \*\*29 December 2026\*\*/);
  });

  it("uses the live NHS Continuing Healthcare URL", () => {
    const care = getCarersDraftBySlug("carers-assessments-care-act-and-funding");
    assert.ok(care);
    assert.match(
      care!.markdown,
      /https:\/\/www\.nhs\.uk\/social-care-and-support\/money-work-and-benefits\/nhs-continuing-healthcare\//,
    );
    assert.equal(
      care!.markdown.includes(
        "/conditions/social-care-and-support-guide/care-services-equipment-and-care-homes/nhs-continuing-healthcare/",
      ),
      false,
    );
  });
});

describe("carers wiki filing", () => {
  it("files Care Act / carer guides under Social Care and Carers, not Starting a Claim", () => {
    const dir = wikiDirForMatter(
      "social_care",
      "Carer's assessments, Care Act funding and NHS Continuing Healthcare: who helps?",
    );
    assert.equal(dir, "Areas/Health and Injury/Social Care and Carers");
    assert.notEqual(dir, "Areas/Courts and Disputes/Starting a Claim");
  });

  it("files carer benefits under Benefits and Universal Credit", () => {
    assert.equal(
      wikiDirForMatter("benefits", "Carer's Allowance and other carer benefits: who helps?"),
      "Areas/Money, Benefits and Debt/Benefits and Universal Credit",
    );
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
