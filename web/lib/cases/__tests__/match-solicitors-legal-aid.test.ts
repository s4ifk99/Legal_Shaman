/**
 * matchSolicitorsForCase: legal-aid area matching and mediator mode (offline, injected search).
 *   npx tsx --conditions=react-server --test lib/cases/__tests__/match-solicitors-legal-aid.test.ts
 */
import { before, describe, test } from "node:test";
import assert from "node:assert";
import type { NearbySearchFn } from "@/lib/solicitors/nearby";
import { distanceMiles } from "@/lib/search/location";

type M = typeof import("../match-solicitors");
let mod: M | null = null;
before(async () => {
  try {
    mod = await import("../match-solicitors");
  } catch (err) {
    console.warn("match-solicitors-legal-aid: skipped (run with --conditions=react-server):", (err as Error).message.slice(0, 80));
  }
});

const TN1 = { lat: 51.1293, lng: 0.261, label: "TN1 1AA", kind: "postcode" as const };
let n = 0;
const la = (title: string, categories: string[], over: Record<string, unknown> = {}) => ({
  id: `legal_aid:${++n}`,
  title,
  entityType: "legal_aid_provider",
  legalAid: true,
  categories,
  practiceAreas: [],
  locationPoint: [51.14 + n / 1000, 0.27],
  postcode: `TN${n} 1AA`,
  phone: "01892 000000",
  ...over,
});
const docs = [
  la("Kent Family Mediation Service", ["family-mediation"]),
  la("Berry Family Solicitors", ["family-law"]),
  la("Elder Immigration LLP", ["immigration-asylum"]),
  la("Clarke Slavery LLP", ["modern-slavery"]),
  la("Rights & Police Law", ["human-rights"]),
  la("Equality Law Centre", ["discrimination"]),
  la("Dock Street Criminal Defence", ["criminal-defence"]),
];
const search: NearbySearchFn = async (a) =>
  docs.filter((d) => {
    const cats = d.categories;
    if (!a.legalAidOnly) return false;
    if (a.categories?.length && !a.categories.some((c) => cats.includes(c))) return false;
    if (a.excludeCategories?.some((c) => cats.includes(c))) return false;
    const [lat, lng] = d.locationPoint;
    return distanceMiles(TN1, { lat, lng }) <= a.radiusMiles;
  });
const deps = { search, resolveOrigin: async () => TN1 };

const run = (story: string, extra: Record<string, unknown> = {}) =>
  mod!.matchSolicitorsForCase({
    kind: "general",
    story,
    mode: "local",
    locationHint: "TN1 1AA",
    legalAidOnly: true,
    deps,
    ...extra,
  });
const names = (r: { solicitors: { name: string }[] }) => r.solicitors.map((s) => s.name);

describe("legal-aid solicitor matching by area", () => {
  test("immigration, police, discrimination, slavery, crime, family → their own category", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    assert.deepStrictEqual(names(await run("My asylum claim was refused")), ["Elder Immigration LLP"]);
    assert.deepStrictEqual(names(await run("I want to sue the police for wrongful arrest and assault")), ["Rights & Police Law"]);
    assert.deepStrictEqual(names(await run("I faced racist discrimination at work", { kind: "employment" })), ["Equality Law Centre"]);
    assert.deepStrictEqual(names(await run("I was trafficked and forced to work")), ["Clarke Slavery LLP"]);
    assert.deepStrictEqual(names(await run("I was charged and have a crown court hearing")), ["Dock Street Criminal Defence"]);
    assert.deepStrictEqual(names(await run("anything", { kind: "divorce" })), ["Berry Family Solicitors"]);
  });
  test("family results never include mediators; matchBasis is specialist", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    const r = await run("I need a family solicitor for divorce and child arrangements");
    assert.ok(!names(r).some((x) => /Mediation/.test(x)));
    assert.strictEqual(r.matchBasis, "specialist");
    assert.strictEqual(r.matchNotice, undefined);
  });
  test("unrecognised story → nearest providers, clearly labelled, still no mediators", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    const r = await run("I need some help please");
    assert.strictEqual(r.matchBasis, "nearest_fallback");
    assert.match(r.matchNotice || "", /nearest legal aid providers/);
    assert.ok(r.solicitors.length > 0 && !names(r).some((x) => /Mediation/.test(x)));
    assert.ok(r.solicitors.every((s) => /not matched to your area/.test(s.matchReason || "")));
  });
  test("an explicit area param wins", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    assert.deepStrictEqual(names(await run("I need some help please", { area: "immigration" })), ["Elder Immigration LLP"]);
  });
});

describe("mediator mode", () => {
  test("returns mediators only (in `mediators`, none in `solicitors`)", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    const r = await run("We want a family mediator for child arrangements", { providerType: "mediator", nation: "england" });
    assert.strictEqual(r.providerType, "mediator");
    assert.deepStrictEqual(r.solicitors, []);
    assert.deepStrictEqual(r.mediators?.map((m) => m.name), ["Kent Family Mediation Service"]);
    assert.strictEqual(r.mediators?.[0].providerType, "mediator");
    assert.ok(r.mediators?.[0].phone);
    assert.ok(r.directoryLinks?.some((l) => /familymediationcouncil/.test(l.url)));
  });
  test("needs a location", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    const r = await run("mediator", { providerType: "mediator", locationHint: "" });
    assert.strictEqual(r.emptyReason, "need_location");
  });
});

describe("recommend-solicitors route", () => {
  test("Scotland/NI users get a notice in mediator mode too, not English mediators", async (t) => {
    if (!mod) return t.skip("needs --conditions=react-server");
    const { POST } = await import("../../../app/api/cases/recommend-solicitors/route");
    const res = await POST(
      new Request("http://x/api/cases/recommend-solicitors", {
        method: "POST",
        body: JSON.stringify({ story: "family mediator please", providerType: "mediator", locationHint: "EH1 1YZ" }),
      }),
    );
    const body = await res.json();
    assert.strictEqual(body.nation, "scotland");
    assert.deepStrictEqual(body.mediators, []);
    assert.ok(body.notice);
  });
});
