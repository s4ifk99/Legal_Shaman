/** Run with: npx tsx --test lib/solicitors/__tests__/legal-aid-matcher.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import { buildNearbyFilter, type NearbySearchFn } from "../nearby";
import { searchLegalAidSolicitors, searchMediators } from "../legal-aid-matcher";
import { distanceMiles } from "@/lib/search/location";
import { buildFilterBy } from "@/lib/search-index/typesense-legal-entities-search";

const TN1 = { lat: 51.1293, lng: 0.261 };
const NEAR = { lat: 51.14, lng: 0.27 };
const FAR = { lat: 51.5, lng: -0.1 };

let n = 0;
type Doc = Record<string, unknown>;
const la = (title: string, categories: string[], at = NEAR, over: Doc = {}): Doc => ({
  id: `legal_aid:${++n}`,
  title,
  entityType: "legal_aid_provider",
  legalAid: true,
  categories,
  practiceAreas: [],
  locationPoint: [at.lat, at.lng],
  postcode: `TN${n} 1AA`,
  phone: "01892 000000",
  ...over,
});
const sra = (title: string, practiceAreas: string[], at = NEAR, over: Doc = {}): Doc => ({
  id: `sra:${++n}`,
  sraId: String(n),
  title,
  entityType: "sra_organisation",
  searchText: "x\nYES\n",
  country: "England",
  practiceAreas,
  locationPoint: [at.lat, at.lng],
  postcode: `ME${n} 1AA`,
  phone: "01634 000000",
  ...over,
});

/** In-memory stand-in for the Typesense filter semantics we rely on. */
function fakeSearch(docs: Doc[]): NearbySearchFn & { calls: Parameters<NearbySearchFn>[0][] } {
  const calls: Parameters<NearbySearchFn>[0][] = [];
  const fn = (async (args) => {
    calls.push(args);
    return docs.filter((d) => {
      if (args.legalAidOnly ? d.legalAid !== true : d.entityType !== "sra_organisation") return false;
      const cats = (d.categories as string[]) || [];
      if (args.categories?.length && !args.categories.some((c) => cats.includes(c))) return false;
      if (args.excludeCategories?.some((c) => cats.includes(c))) return false;
      if (args.titleQuery && !String(d.title).toLowerCase().includes(args.titleQuery.toLowerCase())) return false;
      const [lat, lng] = d.locationPoint as number[];
      return distanceMiles(TN1, { lat, lng }) <= args.radiusMiles;
    });
  }) as NearbySearchFn & { calls: typeof calls };
  fn.calls = calls;
  return fn;
}

describe("buildNearbyFilter with categories", () => {
  const base = { lat: 51.1293, lng: 0.261, radiusMiles: 10, practiceAreas: [], legalAidOnly: true };
  test("includes and excludes category slugs", () => {
    const f = buildNearbyFilter({ ...base, categories: ["immigration-asylum"], excludeCategories: ["family-mediation"] });
    assert.match(f, /categories:=\[`immigration-asylum`\]/);
    assert.match(f, /categories:!=\[`family-mediation`\]/);
    assert.match(f, /legalAid:=true/);
  });
  test("no category args → unchanged filter", () => {
    assert.ok(!/categories/.test(buildNearbyFilter(base)));
  });
});

describe("legal-aid solicitor search", () => {
  const docs = [
    la("Kent Family Mediation Service", ["family-mediation"], { lat: 51.1295, lng: 0.2612 }),
    la("Berry Family Solicitors", ["family-law"], NEAR),
    la("Elder Immigration LLP", ["immigration-asylum"], NEAR),
    la("Clarke Slavery LLP", ["modern-slavery"], NEAR),
    la("Debt Aid Wales", ["debt-management"], NEAR),
    la("Rights & Police Law", ["human-rights"], NEAR),
  ];
  const run = (areas: Parameters<typeof searchLegalAidSolicitors>[0]["areas"], d = docs) =>
    searchLegalAidSolicitors({ origin: TN1, areas, limit: 5, search: fakeSearch(d) });

  test("immigration returns only immigration-asylum providers (not modern slavery)", async () => {
    const r = await run(["immigration"]);
    assert.strictEqual(r.basis, "specialist");
    assert.deepStrictEqual(r.firms.map((f) => f.name), ["Elder Immigration LLP"]);
  });
  test("police claims → human-rights", async () => {
    const r = await run(["police"]);
    assert.deepStrictEqual(r.firms.map((f) => f.name), ["Rights & Police Law"]);
  });
  test("family returns family-law and never the mediation service that is closer", async () => {
    const r = await run(["family"]);
    assert.deepStrictEqual(r.firms.map((f) => f.name), ["Berry Family Solicitors"]);
  });
  test("mediation is excluded even in the nearest-provider fallback", async () => {
    const r = await run([]);
    assert.strictEqual(r.basis, "nearest_fallback");
    assert.ok(r.firms.length >= 4);
    assert.ok(!r.firms.some((f) => /Mediation/.test(f.name)));
    assert.match(r.basisNotice || "", /couldn't tell which area of law/);
  });
  test("area recognised but nothing exists → labelled fallback, not silent", async () => {
    const r = await run(["discrimination"]);
    assert.strictEqual(r.basis, "nearest_fallback");
    assert.match(r.basisNotice || "", /discrimination/);
    assert.match(r.basisNotice || "", /nearest legal aid providers of any kind/);
  });
  test("a far specialist still beats a near non-specialist", async () => {
    const r = await run(["immigration"], [la("Near Debt Firm", ["debt-management"], NEAR), la("London Immigration Law", ["immigration-asylum"], FAR)]);
    assert.strictEqual(r.basis, "specialist");
    assert.deepStrictEqual(r.firms.map((f) => f.name), ["London Immigration Law"]);
  });
  test("the search is asked to exclude family-mediation", async () => {
    const s = fakeSearch(docs);
    await searchLegalAidSolicitors({ origin: TN1, areas: ["family"], limit: 5, search: s });
    assert.ok(s.calls.every((c) => c.excludeCategories?.includes("family-mediation")));
  });
});

describe("mediator mode", () => {
  const docs = [
    la("Kent Family Mediation Service", ["family-mediation"], { lat: 51.1295, lng: 0.2612 }, { postcode: "TN1 1XP" }),
    la("Berry Family Solicitors", ["family-law"], NEAR),
    la("Far Mediation Centre", ["family-mediation"], FAR, { postcode: "SW1A 1AA" }),
    sra("Weald Family Mediation Ltd", ["Family Law"], { lat: 51.135, lng: 0.265 }),
    sra("Weald Commercial Mediation Ltd", ["Commercial"], NEAR),
    sra("Hodge Family Solicitors", ["Family Law"], NEAR),
  ];
  test("only mediation providers, ranked by distance, legal aid and SRA mixed", async () => {
    const r = await searchMediators({ origin: TN1, limit: 5, search: fakeSearch(docs) });
    assert.deepStrictEqual(
      r.firms.map((f) => [f.name, f.mediatorSource]),
      [
        ["Kent Family Mediation Service", "legal_aid"],
        ["Weald Family Mediation Ltd", "sra"],
        ["Far Mediation Centre", "legal_aid"],
      ],
    );
    const dists = r.firms.map((f) => f.distanceMiles);
    assert.deepStrictEqual([...dists].sort((a, b) => a - b), dists);
    assert.ok(!r.firms.some((f) => /Solicitors/.test(f.name)));
  });
  test("one source failing does not lose the other", async () => {
    const s = fakeSearch(docs);
    const flaky: NearbySearchFn = async (a) => {
      if (!a.legalAidOnly) throw new Error("sra down");
      return s(a);
    };
    const r = await searchMediators({ origin: TN1, limit: 5, search: flaky });
    assert.ok(r.firms.length >= 2 && r.firms.every((f) => f.mediatorSource === "legal_aid"));
  });
});

describe("/api/search legal-aid filter", () => {
  test("legal-aid solicitor searches exclude mediation; mediator source selects only it", () => {
    assert.match(buildFilterBy({ legalAidOnly: true })!, /categories:!=`family-mediation`/);
    assert.match(buildFilterBy({ source: "legal_aid" })!, /categories:!=`family-mediation`/);
    const m = buildFilterBy({ source: "mediator" })!;
    assert.match(m, /categories:=`family-mediation`/);
    assert.ok(!/!=/.test(m));
  });
  test("practice hints narrow legal-aid searches to directory categories", () => {
    assert.match(buildFilterBy({ legalAidOnly: true, practiceArea: "immigration" })!, /categories:=\[`immigration-asylum`\]/);
    assert.match(buildFilterBy({ legalAidOnly: true, practiceArea: "police" })!, /categories:=\[`human-rights`\]/);
    assert.ok(!/categories:=\[/.test(buildFilterBy({ legalAidOnly: true, practiceArea: "employment" })!));
  });
  test("general (non legal-aid) searches are untouched", () => {
    assert.strictEqual(buildFilterBy({ source: "sra" }), "entityType:=`sra_organisation`");
  });
});
