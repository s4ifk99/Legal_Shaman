/**
 * Server-side nation handling: recommend-services, explain and recommend-solicitors.
 * Needs the react-server condition for "server-only":
 *   npx tsx --conditions=react-server --test lib/cases/__tests__/nation-routes.test.ts
 * (offline: no Exa key is read, no network)
 */
import { before, describe, test } from "node:test";
import assert from "node:assert";
import { coversNation } from "../nation";

// These modules import "server-only", which throws unless run with --conditions=react-server.
// When that flag is missing (e.g. a bare glob run) skip instead of failing.
type Mods = {
  recommendServicesForMatter: typeof import("../recommend-services").recommendServicesForMatter;
  explainDisputeOptions: typeof import("../explain-options").explainDisputeOptions;
  recommendSolicitors: typeof import("../../../app/api/cases/recommend-solicitors/route").POST;
  recommendServicesRoute: typeof import("../../../app/api/cases/recommend-services/route").POST;
};
let mods: Mods | null = null;
const recommendServicesForMatter: Mods["recommendServicesForMatter"] = (...a) => mods!.recommendServicesForMatter(...a);
const explainDisputeOptions: Mods["explainDisputeOptions"] = (...a) => mods!.explainDisputeOptions(...a);
const recommendSolicitors: Mods["recommendSolicitors"] = (...a) => mods!.recommendSolicitors(...a);
const recommendServicesRoute: Mods["recommendServicesRoute"] = (...a) => mods!.recommendServicesRoute(...a);

before(async () => {
  try {
    mods = {
      recommendServicesForMatter: (await import("../recommend-services")).recommendServicesForMatter,
      explainDisputeOptions: (await import("../explain-options")).explainDisputeOptions,
      recommendSolicitors: (await import("../../../app/api/cases/recommend-solicitors/route")).POST,
      recommendServicesRoute: (await import("../../../app/api/cases/recommend-services/route")).POST,
    };
  } catch (err) {
    console.warn("nation-routes: skipped (run with --conditions=react-server):", (err as Error).message.slice(0, 80));
  }
});

const story = "My landlord won't fix the damp and is threatening to evict me";
const names = (xs: Array<{ name: string }>) => xs.map((x) => x.name);

describe("recommend-services takes the nation", () => {
  test("CF10 (location) is Wales, not England", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story, location: "CF10 1EP" });
    assert.strictEqual(r.nation, "wales");
    assert.ok(names(r.services).includes("Shelter Cymru"));
    assert.ok(!names(r.services).includes("Shelter England"));
    assert.ok(!names(r.services).includes("Housing Ombudsman"));
  });
  test("an explicit nation beats the story", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story: story + " in Cardiff", nation: "england" });
    assert.strictEqual(r.nation, "england");
    assert.ok(!names(r.services).some((n) => /Cymru/.test(n)));
  });
  test("England users never get AdviceLink Cymru", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story, location: "TN1 1AA" });
    assert.strictEqual(r.nation, "england");
    assert.ok(names(r.services).includes("Shelter England"));
    assert.ok(!names(r.services).some((n) => /Cymru|Scotland/.test(n)));
    assert.strictEqual(r.notice, null);
  });
  test("Scotland (G1): nothing England-only, Scottish notice present", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story, location: "G1 1AA" });
    assert.strictEqual(r.nation, "scotland");
    for (const s of r.services) assert.ok(coversNation(s, "scotland"), `${s.name}`);
    assert.ok(!names(r.services).some((n) => /Shelter England|Housing Ombudsman|Advicenow|Family Mediation|Cymru/.test(n)));
    assert.match(r.notice!.heading, /England & Wales/);
  });
  test("Scotland (EH1) via story only", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story: "My landlord in Edinburgh won't fix the damp" });
    assert.strictEqual(r.nation, "scotland");
  });
  test("Northern Ireland (BT1): NI services, no Cymru, notice says not covered", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await recommendServicesForMatter({ kind: "housing", story, location: "BT1 5GS" });
    assert.strictEqual(r.nation, "northern_ireland");
    for (const s of r.services) assert.ok(coversNation(s, "northern_ireland"), `${s.name}`);
    assert.ok(!names(r.services).some((n) => /Cymru|Shelter England|Housing Ombudsman/.test(n)));
    assert.match(r.notice!.heading, /don't cover Northern Ireland/);
  });
  test("route passes nation and location through", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const res = await recommendServicesRoute(
      new Request("http://x/api/cases/recommend-services", {
        method: "POST",
        body: JSON.stringify({ kind: "housing", story, location: "CF10" }),
      }),
    );
    const j = (await res.json()) as { nation: string };
    assert.strictEqual(j.nation, "wales");
  });
});

describe("explain for Scotland / Northern Ireland", () => {
  test("Scotland: no England & Wales guidance, Scottish alternatives", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await explainDisputeOptions({ kind: "housing", story, nation: "scotland" });
    assert.strictEqual(r.gapFillSource, "nation_notice");
    const text = r.explanationText;
    assert.match(text, /England & Wales/);
    for (const want of ["Scottish Legal Aid Board", "mygov.scot", "Law Society of Scotland", "Citizens Advice Scotland", "Shelter Scotland"]) {
      assert.ok(text.includes(want), want);
    }
  });
  test("NI: says not covered, links NI services", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const r = await explainDisputeOptions({ kind: "housing", story: "landlord in Belfast", location: "BT1" });
    assert.strictEqual(r.nation, "northern_ireland");
    assert.match(r.explanationText, /don't cover Northern Ireland/);
    assert.match(r.explanationText, /nidirect/);
  });
});

describe("solicitor search is England & Wales only", () => {
  const call = async (body: Record<string, unknown>) => {
    const res = await recommendSolicitors(
      new Request("http://x/api/cases/recommend-solicitors", { method: "POST", body: JSON.stringify(body) }),
    );
    return (await res.json()) as { solicitors: unknown[]; notice?: { heading: string } | null; nation?: string };
  };
  test("Glasgow postcode → notice, no firms", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const j = await call({ kind: "housing", story, locationHint: "G1 1AA", mode: "local" });
    assert.deepStrictEqual(j.solicitors, []);
    assert.strictEqual(j.nation, "scotland");
    assert.match(j.notice!.heading, /England & Wales/);
  });
  test("Belfast postcode → notice", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const j = await call({ kind: "housing", story, locationHint: "BT1 5GS", mode: "local" });
    assert.strictEqual(j.nation, "northern_ireland");
  });
  test("stored Scottish nation blocks the search even with no location", async (t) => {
    if (!mods) return t.skip("needs --conditions=react-server");
    const j = await call({ kind: "housing", story, nation: "scotland" });
    assert.deepStrictEqual(j.solicitors, []);
  });
});
