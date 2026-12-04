/** Run with: npx tsx --test lib/probono/__tests__/guide-dataset.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import signpostingResources from "../../../data/signposting-resources.json";
import { allGuideResources, compareGuideResources } from "../guide-dataset";
import {
  mergeGuideResourcesIntoSignposting,
  SCOTLAND_SECTIONS,
  START_HERE_TITLE,
  WALES_SECTIONS,
} from "../signposting-merge";
import {
  CATEGORY_PAGE_SIZE,
  getCategoryListingCount,
  getCategoryListings,
  getVisibleSubcategories,
  paginate,
} from "../category-listings";
import { getAllSubcategories } from "../../data";
import {
  detectGuideTopics,
  GUIDE_DATASET_SERVICES,
  guideServicesFor,
} from "../../cases/pro-bono-guide-knowledge";
import { freeServicesForKind, FREE_SERVICES_LIMIT } from "../../cases/free-services";

const R = allGuideResources();
const byName = (re: RegExp) => R.find((r) => re.test(r.name));

describe("Pro Bono guide dataset integrity", () => {
  test("has every guide and a sensible size", () => {
    assert.ok(R.length >= 400, `expected >= 400 resources, got ${R.length}`);
    for (const g of ["england_wales_2025", "wales_2024", "scotland_2024"]) {
      assert.ok(R.some((r) => r.sources.some((s) => s.guide === g)), `no resources from ${g}`);
    }
  });

  test("ids unique; fields valid; every entry reachable by URL or phone", () => {
    const ids = new Set<string>();
    for (const r of R) {
      assert.ok(!ids.has(r.id), `duplicate id ${r.id}`);
      ids.add(r.id);
      assert.ok(r.name.trim().length > 2, r.id);
      assert.ok(!/name not parsed|^Application|^Areas of law|^Webchat/i.test(r.name), `unparsed name: ${r.name}`);
      assert.ok(r.blurb.length >= 20, `${r.id} blurb too short`);
      assert.ok(["A", "B", "C"].includes(r.tier), r.id);
      assert.ok(r.nations.length > 0, `${r.id} has no nations`);
      for (const n of r.nations) assert.ok(["england", "wales", "scotland", "northern_ireland"].includes(n), `${r.id}: ${n}`);
      assert.ok(r.topics.length > 0, `${r.id} has no topics`);
      assert.ok(r.url || r.phone, `${r.id} has neither url nor phone`);
      if (r.url) assert.match(r.url, /^https:\/\//, `${r.id} url not https`);
    }
  });

  test("no duplicate destinations", () => {
    const seen = new Map<string, string>();
    for (const r of R) {
      if (!r.url) continue;
      const k = r.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "").toLowerCase();
      assert.ok(!seen.has(k), `${r.id} duplicates ${seen.get(k)} (${k})`);
      seen.set(k, r.id);
    }
  });

  test("Tier A national resources are present and sort first", () => {
    const required = [
      /^RCJ Advice/, /^Free Legal Answers/, /CLEO/, /A4ID/, /^TrustLaw/, /Law Society — help with paying legal costs/,
      /^Cafcass/, /CPAG/, /Trussell/, /IFAN/, /Household Support Fund/, /GOV\.UK — cost of living/, /^Advocate/, /^AdviceUK/,
    ];
    for (const re of required) {
      const r = byName(re);
      assert.ok(r, `missing ${re}`);
      assert.strictEqual(r!.tier, "A", `${r!.name} should be tier A`);
      assert.ok(r!.national, `${r!.name} should be national`);
    }
    const sorted = [...R].sort(compareGuideResources);
    const firstNonNational = sorted.findIndex((r) => !r.national);
    assert.ok(sorted.slice(firstNonNational).every((r) => !r.national));
  });

  test("Scotland and Wales essentials are in", () => {
    for (const re of [/Scottish Legal Aid Board/, /Clan Childlaw/, /PDSO/, /Law Society of Scotland/, /Citizens Advice Scotland/, /Govan Law Centre/, /Strathclyde.*Law Clinic/]) {
      const r = byName(re);
      assert.ok(r, `missing ${re}`);
      assert.ok(r!.nations.includes("scotland"), `${r!.name} not tagged scotland`);
    }
    for (const re of [/Shelter Cymru/, /SNAP Cymru/, /Public Services Ombudsman for Wales/, /Swansea Law Clinic/, /Citizens Advice Wrexham/]) {
      const r = byName(re);
      assert.ok(r, `missing ${re}`);
      assert.deepStrictEqual(r!.nations, ["wales"], `${r!.name} should be Wales-only`);
    }
  });
});

describe("/signposting merge", () => {
  const base = signpostingResources.sections;
  const merged = mergeGuideResourcesIntoSignposting(base);

  test("starts with the Tier A national section incl. Advocate and AdviceUK", () => {
    assert.strictEqual(merged[0].title, START_HERE_TITLE);
    const names = merged[0].resources.map((r) => r.name);
    for (const re of [/^Advocate/, /^AdviceUK/, /^RCJ Advice/, /^Free Legal Answers/, /Trussell/]) {
      assert.ok(names.some((n) => re.test(n)), `start-here missing ${re}`);
    }
    assert.ok(!names.some((n) => /TrustLaw|A4ID/.test(n)), "organisation-only services are not public doors");
  });

  test("keeps every curated entry, in order, at the top of its section", () => {
    for (const s of base) {
      const m = merged.find((x) => x.title === s.title);
      assert.ok(m, `lost section ${s.title}`);
      assert.deepStrictEqual(m!.resources.slice(0, s.resources.length), s.resources);
    }
  });

  test("adds Wales and Scotland sections; devolved-only services stay there", () => {
    const titles = merged.map((s) => s.title);
    for (const t of [WALES_SECTIONS.housing, WALES_SECTIONS.education, WALES_SECTIONS.health, SCOTLAND_SECTIONS.legalAid, SCOTLAND_SECTIONS.lawCentres, SCOTLAND_SECTIONS.clinics]) {
      assert.ok(titles.includes(t), `missing section ${t}`);
    }
    const scotOnly = new Set(R.filter((r) => r.nations.length === 1 && r.nations[0] === "scotland").map((r) => r.name));
    const walesOnly = new Set(R.filter((r) => r.nations.length === 1 && r.nations[0] === "wales").map((r) => r.name));
    for (const s of merged) {
      if (s.title.startsWith("Scotland:") || s.title.startsWith("Wales:") || s.title === START_HERE_TITLE) continue;
      for (const r of s.resources) {
        assert.ok(!scotOnly.has(r.name), `${r.name} (Scotland-only) in ${s.title}`);
        assert.ok(!walesOnly.has(r.name), `${r.name} (Wales-only) in ${s.title}`);
      }
    }
    const slab = merged.find((s) => s.title === SCOTLAND_SECTIONS.legalAid)!.resources.map((r) => r.name);
    assert.ok(slab.some((n) => /Scottish Legal Aid Board/.test(n)));
  });

  test("lists every public, reachable guide resource somewhere", () => {
    const listed = new Set(merged.flatMap((s) => s.resources.map((r) => r.name)));
    const missing = R.filter((r) => !r.existing.free && (r.url || r.phone) && !listed.has(r.name));
    assert.deepStrictEqual(missing.map((r) => r.name), []);
  });
});

describe("results: guide services by topic and nation", () => {
  const names = (xs: { name: string }[]) => xs.map((x) => x.name);

  test("dataset services exclude organisation-only and paid entries", () => {
    assert.ok(GUIDE_DATASET_SERVICES.length > 250);
    assert.ok(!GUIDE_DATASET_SERVICES.some((s) => /TrustLaw|A4ID|Find a Solicitor|Direct Access/.test(s.name)));
  });

  test("story topics are detected", () => {
    assert.ok(detectGuideTopics("The Home Office refused my asylum claim").includes("immigration"));
    assert.ok(detectGuideTopics("my ex is abusive and I need a non-molestation order").includes("domestic_abuse"));
    assert.ok(!detectGuideTopics("I will pay the deposit").includes("bereavement"));
  });

  test("Scotland housing gets Scottish doors, not England-only ones", () => {
    const out = guideServicesFor("housing", "scotland", 8, "My landlord in Glasgow is evicting me");
    const n = names(out);
    assert.ok(n.some((x) => /Shelter Scotland|Citizens Advice Scotland|Govan|Legal Services Agency|Castlemilk|Dundee|Fife/.test(x)), n.join(" | "));
    assert.ok(!n.some((x) => /Shelter England|Housing Loss Prevention|Shelter Cymru/.test(x)), n.join(" | "));
  });

  test("England never gets Wales-only devolved services", () => {
    const walesOnly = new Set(GUIDE_DATASET_SERVICES.filter((s) => s.nations.length === 1 && s.nations[0] === "wales").map((s) => s.name));
    for (const kind of ["housing", "employment", "benefits", "general"] as const) {
      for (const nation of ["england", "unknown"] as const) {
        const out = guideServicesFor(kind, nation, 8, "help me");
        assert.ok(!out.some((x) => walesOnly.has(x.name)), `${kind}/${nation}: ${names(out).join(" | ")}`);
      }
    }
  });

  test("Wales housing surfaces Welsh services", () => {
    const n = names(guideServicesFor("housing", "wales", 8, "my landlord in Cardiff won't do repairs"));
    assert.ok(n.some((x) => /Shelter Cymru|Wallich|Rent Smart Wales|Welsh Government|North Wales Community Law|Riverside/.test(x)), n.join(" | "));
  });

  test("specialist charities surface from the story", () => {
    const imm = names(freeServicesForKind("general", "The Home Office refused my visa and I may be deported", "england"));
    assert.ok(imm.length <= FREE_SERVICES_LIMIT);
    assert.ok(
      imm.some((x) => /Praxis|Joint Council|Migrant|Refugee|Asylum|Bail for Immigration|Detention Action|Right to Remain|Rainbow|KIND/.test(x)),
      imm.join(" | "),
    );
    const da = names(freeServicesForKind("divorce", "My husband is abusive and controlling; I need a non-molestation order", "england"));
    assert.ok(da.some((x) => /Women|Refuge|Domestic|Men's Advice|Galop|FLOWS|RCJ|Rights of Women|Surviving Economic Abuse|Southall/.test(x)), da.join(" | "));
  });

  test("Tier A nationals lead for a general matter", () => {
    const n = names(guideServicesFor("general", "england", 6, ""));
    assert.ok(n.some((x) => /RCJ Advice|Free Legal Answers|Advicelocal|Citizens Advice|AdviceUK|Law Society/.test(x)), n.join(" | "));
  });
});

describe("directory category pages", () => {
  const HIDDEN_OK = new Set([
    "fraud-financial-crime", "motoring-offences", "crown-court", "slip-trip-claims", "product-liability",
    "industrial-disease", "trade-marks", "copyright", "trade-secrets", "ip-litigation", "licensing",
    "media-entertainment", "debt-recovery", "regulatory-defence", "licensing-permits",
  ]);

  test("no visible category is empty; only the known no-free-help categories are hidden", () => {
    const all = getAllSubcategories();
    const visible = new Set(getVisibleSubcategories().map((s) => s.slug));
    for (const s of all) {
      if (visible.has(s.slug)) assert.ok(getCategoryListingCount(s.slug) > 0, s.slug);
      else assert.ok(HIDDEN_OK.has(s.slug), `unexpectedly hidden: ${s.slug}`);
    }
    assert.ok(visible.size >= all.length - HIDDEN_OK.size);
  });

  test("previously empty free categories now have listings", () => {
    for (const slug of ["legal-aid-checker", "pro-bono-clinics", "advicenow-guides", "release-drug-law", "consumer-rights", "community-care", "judicial-review", "ccjs"]) {
      assert.ok(getCategoryListingCount(slug) > 0, slug);
    }
  });

  test("human-rights no longer bundles family, immigration or mediation legal-aid providers", () => {
    const hr = getCategoryListings("human-rights");
    assert.ok(hr.length < CATEGORY_PAGE_SIZE * 10, `human-rights still oversized: ${hr.length}`);
    const bundled = hr.filter((l) => /\b(family|immigration|mediation)\b/i.test(l.legalAidGovCategory ?? ""));
    assert.strictEqual(bundled.length, 0, "family/immigration/mediation providers belong in their own categories");
    for (const slug of ["family-law", "family-mediation", "immigration-asylum"]) {
      assert.ok(getCategoryListingCount(slug) > 0, `${slug} has listings`);
    }
  });

  test("oversized categories are paged", () => {
    for (const slug of ["family-law", "criminal-defence"]) {
      const all = getCategoryListings(slug);
      assert.ok(all.length > CATEGORY_PAGE_SIZE * 10, `${slug} has ${all.length}`);
      const p1 = paginate(all, 1);
      assert.strictEqual(p1.items.length, CATEGORY_PAGE_SIZE);
      if (all.some((l) => l.isGuideResource)) assert.ok(p1.items[0].isGuideResource, "guide resources lead");
      const last = paginate(all, 99999);
      assert.strictEqual(last.page, last.totalPages);
      assert.ok(last.items.length > 0 && last.items.length <= CATEGORY_PAGE_SIZE);
      assert.strictEqual(paginate(all, Number.NaN).page, 1);
    }
  });
});
