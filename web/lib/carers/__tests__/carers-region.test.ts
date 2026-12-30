import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCarersCategories } from "@/lib/signpost/carers-categories";
import { detectCarersRegion, extractPostcodeDistrict } from "@/lib/signpost/dorset-postcodes";
import { listCarersDrafts, getCarersDraftBySlug, assertCarersDraftFilesPresent } from "@/lib/carers/drafts";
import {
  carersHubPublic,
  carersPreviewQueryAllowed,
  carersVisibleFor,
} from "@/lib/carers/visibility";
import { wikiDirForMatter } from "@/lib/blog-drafts/local-queue";
import { groundChecklist } from "@/lib/cases/advisor-rules";

describe("detectCarersRegion", () => {
  it("honours region=dorset / bcp / both", () => {
    assert.equal(detectCarersRegion({ region: "dorset" }), "dorset");
    assert.equal(detectCarersRegion({ region: "bcp" }), "bcp");
    assert.equal(detectCarersRegion({ region: "both" }), "both");
  });

  it("maps Dorset Council districts including BH19/BH20/BH22/BH31", () => {
    assert.equal(detectCarersRegion({ location: "DT1 1AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH19 1AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH20 4RA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH22 9AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "BH31 6AA" }), "dorset");
    assert.equal(detectCarersRegion({ location: "SP8 4AA" }), "dorset");
  });

  it("maps core BCP districts", () => {
    assert.equal(detectCarersRegion({ location: "BH1 1AA" }), "bcp");
    assert.equal(detectCarersRegion({ location: "BH15 1AA" }), "both"); // ambiguous fringe
    assert.equal(detectCarersRegion({ location: "BH18 8AA" }), "bcp");
    assert.equal(detectCarersRegion({ location: "BH23 1AA" }), "bcp");
  });

  it("marks ambiguous Dorset/BCP districts as both", () => {
    assert.equal(detectCarersRegion({ location: "BH16 5AA" }), "both");
    assert.equal(detectCarersRegion({ location: "BH21 1AA" }), "both");
    assert.equal(detectCarersRegion({ location: "BH13 7AA" }), "both");
  });

  it("recognises Dorset and BCP town names", () => {
    assert.equal(detectCarersRegion({ location: "Dorchester" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Wareham" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Swanage" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Wimborne" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Ferndown" }), "dorset");
    assert.equal(detectCarersRegion({ location: "Bournemouth" }), "bcp");
    assert.equal(detectCarersRegion({ location: "Poole" }), "bcp");
    assert.equal(detectCarersRegion({ location: "Christchurch" }), "bcp");
  });

  it("defaults unknown locations to national", () => {
    assert.equal(detectCarersRegion({ location: "Leeds" }), "national");
    assert.equal(detectCarersRegion({ location: "BH25 1AA" }), "national"); // New Forest
  });

  it("extracts postcode districts", () => {
    assert.equal(extractPostcodeDistrict("bh20 4ra"), "BH20");
    assert.equal(extractPostcodeDistrict("DT1"), "DT1");
  });
});

describe("buildCarersCategories", () => {
  it("puts Help & Care first for Dorset", () => {
    const categories = buildCarersCategories("dorset");
    assert.equal(categories[0]?.slug, "dorset-council-area");
    assert.match(categories[0]?.links[0]?.label ?? "", /Help & Care|Dorset Carer Service/i);
    assert.match(categories[0]?.links[0]?.note ?? "", /0303 303 0153/);
  });

  it("puts BCP Carer Support first for BCP and uses the live site", () => {
    const categories = buildCarersCategories("bcp");
    assert.equal(categories[0]?.slug, "bcp-area");
    assert.match(categories[0]?.links[0]?.url ?? "", /bcpcarersupport\.org/);
    assert.match(categories[0]?.links[0]?.note ?? "", /01202 128 787/);
  });

  it("lists both local services for ambiguous districts", () => {
    const categories = buildCarersCategories("both");
    assert.equal(categories[0]?.slug, "dorset-council-area");
    assert.equal(categories[1]?.slug, "bcp-area");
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

describe("carers publish filing", () => {
  it("files social care / carer assessment guides under Adult Social Care and Carers", () => {
    assert.equal(
      wikiDirForMatter("social_care", "Carer's assessments, Care Act funding and NHS Continuing Healthcare: who helps?"),
      "Areas/Health and Injury/Adult Social Care and Carers",
    );
    assert.equal(
      wikiDirForMatter("family", "Young carers: assessments, school support and benefits age rules: who helps?"),
      "Areas/Health and Injury/Adult Social Care and Carers",
    );
  });
});

describe("groundChecklist non-English", () => {
  it("keeps Polish and Arabic checklist steps that would fail Latin token overlap", () => {
    const corpus = [
      "Citizens Advice Free advice on benefits, debt and employment",
      "Carer's Allowance is paid to people who care for someone for at least 35 hours a week.",
    ];
    const pl = groundChecklist({
      items: [
        "Skontaktuj się z Citizens Advice po bezpłatną poradę",
        "Sprawdź warunki na stronie GOV.UK",
        "Zachowaj kopie pism z urzędu",
      ],
      groundingCorpus: corpus,
    });
    assert.ok(pl.length >= 2, `expected Polish steps kept, got ${JSON.stringify(pl)}`);

    const ar = groundChecklist({
      items: [
        "اتصل بخدمة Citizens Advice للحصول على مشورة مجانية",
        "تحقق من شروط الأهلية على GOV.UK",
      ],
      groundingCorpus: corpus,
    });
    assert.equal(ar.length, 2);
  });
});
