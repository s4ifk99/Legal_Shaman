/**
 * Nation resolution, coverage gating and the per-nation services lists.
 * Run: npx tsx --test lib/cases/__tests__/nation.test.ts
 */
import { describe, test } from "node:test";
import assert from "node:assert";
import {
  ALL_NATIONS,
  coverageOf,
  coversNation,
  deriveNationAnswers,
  directoriesCoverNation,
  filterByNation,
  inferNationFromText,
  nationFromAnswers,
  nationFromPostcode,
  nationNotice,
  orderForNation,
  parseNationAnswer,
  resolveNation,
} from "../nation";
import { freeServicesForKind } from "../free-services";
import { detectGuideNation, guideServicesFor } from "../pro-bono-guide-knowledge";
import { buildActionPlan } from "../build-action-plan";

const names = (xs: Array<{ name: string }>) => xs.map((x) => x.name);
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

describe("postcode → nation", () => {
  const cases: Array<[string, string | null]> = [
    ["CF10 1EP", "wales"],
    ["CF10", "wales"],
    ["SA1 3AA", "wales"],
    ["LL57 1AA", "wales"],
    ["NP20 4AA", "wales"],
    ["CH5 3AA", "wales"],
    ["CH1 2AA", "england"],
    ["TN1 1AA", "england"],
    ["TN1", "england"],
    ["SW1A 1AA", "england"],
    ["G1 1AA", "scotland"],
    ["G1", "scotland"],
    ["EH1 1YZ", "scotland"],
    ["EH1", "scotland"],
    ["AB10 1AA", "scotland"],
    ["TD15 1AA", "england"], // Berwick-upon-Tweed
    ["TD1 1AA", "scotland"],
    ["BT1 5GS", "northern_ireland"],
    ["BT1", "northern_ireland"],
    ["JE2 3AA", null],
    ["hello", null],
  ];
  for (const [pc, nation] of cases) {
    test(`${pc} → ${nation}`, () => assert.strictEqual(nationFromPostcode(pc), nation));
  }
});

describe("resolveNation", () => {
  test("CF10 as the location → Wales via postcode", () => {
    assert.deepStrictEqual(resolveNation({ location: "CF10 1EP" }), { nation: "wales", source: "postcode" });
  });
  test("explicit answer beats a conflicting postcode", () => {
    assert.deepStrictEqual(resolveNation({ explicit: "scotland", location: "CF10" }), {
      nation: "scotland",
      source: "explicit",
    });
  });
  test("postcode beats the story", () => {
    assert.strictEqual(resolveNation({ location: "G1 1AA", story: "my landlord in London" }).nation, "scotland");
  });
  test("a town in the location field", () => {
    assert.strictEqual(resolveNation({ location: "Glasgow" }).nation, "scotland");
    assert.strictEqual(resolveNation({ location: "Belfast" }).nation, "northern_ireland");
    assert.strictEqual(resolveNation({ location: "Tunbridge Wells" }).nation, "england");
  });
  test("nothing known → null", () => {
    assert.deepStrictEqual(resolveNation({ story: "My landlord kept my deposit." }), { nation: null, source: null });
  });
});

describe("story place-name inference", () => {
  const cases: Array<[string, string | null]> = [
    ["My landlord in Cardiff won't return my deposit", "wales"],
    ["I live in Swansea and was dismissed", "wales"],
    ["I rent a flat in Glasgow", "scotland"],
    ["Edinburgh letting agent kept my deposit", "scotland"],
    ["I got a summons from the sheriff court", "scotland"],
    ["Landlord in Belfast is evicting me", "northern_ireland"],
    ["My employer in Manchester dismissed me", "england"],
    ["I live in Tunbridge Wells, Kent", "england"],
    ["Postcode CF10 1EP, landlord won't fix the boiler", "wales"],
    ["Postcode BT1 5GS", "northern_ireland"],
    // no signal / ambiguous words must NOT infer a nation
    ["I was reading the contract and it says nothing about notice", null],
    ["My NI contributions are wrong", null],
    ["I had a bath installed and the builder left", null],
    ["Landlord in Newport won't return my deposit", null],
    // places from several nations and no 'I live in' → ask
    ["My landlord is in London but the flat is in Cardiff", null],
  ];
  for (const [text, nation] of cases) {
    test(`"${text}" → ${nation}`, () => assert.strictEqual(inferNationFromText(text).nation, nation));
  }
  test("'I live in' wins over other places mentioned", () => {
    assert.strictEqual(
      inferNationFromText("My landlord is based in London but I live in Cardiff").nation,
      "wales",
    );
  });
  test("detectGuideNation delegates and returns 'unknown'", () => {
    assert.strictEqual(detectGuideNation("a flat in Glasgow"), "scotland");
    assert.strictEqual(detectGuideNation("nothing here"), "unknown");
  });
});

describe("asking once", () => {
  test("parseNationAnswer", () => {
    assert.strictEqual(parseNationAnswer("Scotland"), "scotland");
    assert.strictEqual(parseNationAnswer("I'm in Northern Ireland"), "northern_ireland");
    assert.strictEqual(parseNationAnswer("Wales"), "wales");
    assert.strictEqual(parseNationAnswer("england"), "england");
    assert.strictEqual(parseNationAnswer("CF10 1EP"), "wales");
    assert.strictEqual(parseNationAnswer("not sure"), null);
  });
  test("deriveNationAnswers stores nation, source and the legacy mirror", () => {
    const patch = deriveNationAnswers({ solicitorLocation: "CF10 1EP" }, "landlord problem");
    assert.deepStrictEqual(patch, { nation: "wales", nationSource: "postcode", ukNation: "wales" });
  });
  test("an explicit answer is never overridden", () => {
    const patch = deriveNationAnswers(
      { nation: "england", nationSource: "explicit", solicitorLocation: "CF10 1EP" },
      "story about Glasgow",
    );
    assert.strictEqual(patch.nation, "england");
  });
  test("a story guess is upgraded by a later postcode", () => {
    const patch = deriveNationAnswers(
      { nation: "england", nationSource: "story", solicitorLocation: "EH1 1YZ" },
      "my landlord in London",
    );
    assert.strictEqual(patch.nation, "scotland");
  });
  test("legacy ukNation is read", () => {
    assert.strictEqual(nationFromAnswers({ ukNation: "wales" }), "wales");
    assert.strictEqual(nationFromAnswers({ ukNation: "unknown" }), null);
  });
});

describe("coverage field", () => {
  test("default is UK-wide when no field and no rule", () => {
    assert.deepStrictEqual([...coverageOf({ id: "x", name: "Some charity", url: "https://example.org" })], [...ALL_NATIONS]);
  });
  test("explicit field wins", () => {
    assert.deepStrictEqual([...coverageOf({ nations: ["wales"], name: "Shelter England" })], ["wales"]);
  });
  test("unknown nation keeps everything", () => {
    assert.strictEqual(coversNation({ nations: ["wales"] }, null), true);
  });
  test("filterByNation + orderForNation", () => {
    const items = [
      { id: "a", nations: ["england", "wales"] as const },
      { id: "b", nations: ["wales"] as const },
      { id: "c", nations: ["england"] as const },
    ];
    assert.deepStrictEqual(ids(filterByNation(items, "wales")), ["a", "b"]);
    assert.deepStrictEqual(ids(orderForNation(filterByNation(items, "wales"), "wales")), ["b", "a"]);
    assert.deepStrictEqual(ids(filterByNation(items, "northern_ireland")), []);
  });
  test("directories are England & Wales", () => {
    assert.strictEqual(directoriesCoverNation("england"), true);
    assert.strictEqual(directoriesCoverNation("wales"), true);
    assert.strictEqual(directoriesCoverNation("scotland"), false);
    assert.strictEqual(directoriesCoverNation("northern_ireland"), false);
    assert.strictEqual(directoriesCoverNation(null), true);
  });
});

describe("free services per nation (housing)", () => {
  const story = "My landlord won't fix the damp and is threatening eviction";
  const england = freeServicesForKind("housing", story, "england");
  const wales = freeServicesForKind("housing", story, "wales");
  const scotland = freeServicesForKind("housing", story, "scotland");
  const ni = freeServicesForKind("housing", story, "northern_ireland");

  test("England: Shelter England, no Welsh/Scottish orgs; Housing Ombudsman only once social landlord is known", () => {
    assert.ok(names(england).includes("Shelter England"));
    // Private/unknown landlord: do not surface Housing Ombudsman yet.
    assert.ok(!names(england).includes("Housing Ombudsman"));
    assert.ok(!ids(england).some((i) => /cymru|wales|scotland/.test(i)));
    assert.ok(!names(england).some((n) => /AdviceLink Cymru|Shelter Cymru|Shelter Scotland/.test(n)));
    const social = freeServicesForKind(
      "housing",
      "My housing association won't fix the damp and is threatening eviction",
      "england",
    );
    assert.ok(names(social).includes("Housing Ombudsman"));
  });
  test("Wales: Welsh orgs first, no Shelter England / Housing Ombudsman", () => {
    assert.ok(!names(wales).includes("Shelter England"));
    assert.ok(!names(wales).includes("Housing Ombudsman"));
    assert.ok(names(wales).includes("Shelter Cymru"));
    assert.ok(coverageOf(wales[0]).length === 1 && coverageOf(wales[0])[0] === "wales", `first is Welsh: ${wales[0].name}`);
  });
  test("Scotland: nothing England-only", () => {
    for (const s of scotland) assert.ok(coversNation(s, "scotland"), `${s.name} should cover Scotland`);
    assert.ok(!names(scotland).some((n) => /Shelter England|Housing Ombudsman|Advicenow|Family Mediation|AdviceLink Cymru/.test(n)));
    assert.ok(names(scotland).some((n) => /Shelter Scotland/.test(n)));
  });
  test("Northern Ireland: no AdviceLink Cymru, no England-only, has NI services", () => {
    for (const s of ni) assert.ok(coversNation(s, "northern_ireland"), `${s.name} should cover NI`);
    assert.ok(!names(ni).some((n) => /Cymru|Shelter England|Housing Ombudsman/.test(n)));
    assert.ok(names(ni).includes("Housing Rights"));
  });
  test("unknown nation never shows Welsh-only or Scottish-only orgs", () => {
    const unknown = freeServicesForKind("housing", story);
    assert.ok(!names(unknown).some((n) => /Cymru|Scotland/.test(n)));
  });
});

describe("other matters per nation", () => {
  test("divorce: FMC and Advicenow hidden for Scotland, Scottish mediation shown", () => {
    const s = freeServicesForKind("divorce", "separating from my husband", "scotland");
    assert.ok(!names(s).some((n) => /Family Mediation Council|Advicenow/.test(n)));
    assert.ok(names(s).some((n) => /Scottish Mediation|Relationships Scotland/.test(n)));
  });
  test("employment: ACAS hidden for NI, LRA shown", () => {
    const s = freeServicesForKind("employment", "unfair dismissal", "northern_ireland");
    assert.ok(!names(s).includes("ACAS"));
    assert.ok(names(s).includes("Labour Relations Agency"));
  });
  test("solicitor complaint: Scotland gets SLCC, not the Legal Ombudsman", () => {
    const s = freeServicesForKind("general", "my solicitor lost my papers and I want to complain about my solicitor", "scotland");
    assert.ok(names(s).includes("Scottish Legal Complaints Commission"), names(s).join(", "));
    assert.ok(!names(s).includes("Legal Ombudsman"));
  });
  test("every guide service has a resolved coverage", () => {
    for (const n of ["england", "wales", "scotland", "northern_ireland", "unknown"] as const) {
      for (const k of ["housing", "benefits", "debt", "employment", "divorce", "consumer"] as const) {
        for (const s of guideServicesFor(k, n, 20)) assert.ok(coverageOf(s).length > 0);
      }
    }
  });
});

describe("notices", () => {
  test("Scotland notice says directories are England & Wales and links Scottish alternatives", () => {
    const n = nationNotice("scotland")!;
    assert.match(n.heading, /England & Wales/);
    const l = n.links.map((x) => x.name).join(" | ");
    for (const want of ["Scottish Legal Aid Board", "mygov.scot", "Law Society of Scotland", "Citizens Advice Scotland", "Shelter Scotland"]) {
      assert.ok(l.includes(want), `missing ${want}`);
    }
  });
  test("NI notice says not covered and links NI services", () => {
    const n = nationNotice("northern_ireland")!;
    assert.match(n.heading, /don't cover Northern Ireland/);
    assert.ok(n.links.some((x) => /nidirect/.test(x.url)));
    assert.ok(n.links.some((x) => /lawcentreni/.test(x.url)));
  });
  test("no notice for England / Wales / unknown", () => {
    assert.strictEqual(nationNotice("england"), null);
    assert.strictEqual(nationNotice("wales"), null);
    assert.strictEqual(nationNotice(null), null);
  });
});

describe("action plan carries the nation", () => {
  const base = { story: "Landlord keeps my deposit", answers: {} as Record<string, unknown> };
  test("postcode in solicitorLocation → plan.nation wales", () => {
    const plan = buildActionPlan({
      disputeKind: "housing",
      title: "t",
      fundingKnowledge: null,
      fundingPreference: null,
      story: base.story,
      answers: { solicitorLocation: "CF10 1EP" } as never,
    } as never);
    assert.strictEqual(plan.nation, "wales");
    assert.ok(names(plan.freeServices || []).includes("Shelter Cymru"));
    assert.ok(!names(plan.freeServices || []).includes("Shelter England"));
  });
  test("explicit Scotland answer → plan.nation scotland, no England-only doors", () => {
    const plan = buildActionPlan({
      disputeKind: "housing",
      title: "t",
      fundingKnowledge: null,
      fundingPreference: null,
      story: base.story,
      answers: { nation: "scotland", nationSource: "explicit" } as never,
    } as never);
    assert.strictEqual(plan.nation, "scotland");
    assert.ok(!names(plan.freeServices || []).some((n) => /Shelter England|Housing Ombudsman/.test(n)));
  });
});

describe("chat flow stores the nation", () => {
  // Imported lazily: flow.ts pulls in the whole chat flow.
  const base = async () => {
    const { createInitialFlow } = await import("../flow");
    return createInitialFlow(true);
  };

  test("asks once when nothing tells us, and stores an explicit answer incl. Northern Ireland", async () => {
    const { advanceFlow } = await import("../flow");
    const s0 = await base();
    const asking = {
      ...s0,
      phase: "uk_nation" as const,
      disputeKind: "housing" as const,
      answers: { ...s0.answers, disputeKind: "housing" as const, disputeStory: "Landlord problem" },
    };
    const out = advanceFlow(asking, "Northern Ireland");
    assert.strictEqual(out.state.answers.nation, "northern_ireland");
    assert.strictEqual(out.state.answers.nationSource, "explicit");
    assert.strictEqual(out.state.answers.ukNation, "northern_ireland");
    assert.notStrictEqual(out.state.phase, "uk_nation"); // not asked again
  });

  test("an unclear answer re-uses the default and does not loop", async () => {
    const { advanceFlow } = await import("../flow");
    const s0 = await base();
    const out = advanceFlow(
      { ...s0, phase: "uk_nation" as const, disputeKind: "housing" as const, answers: { ...s0.answers, disputeKind: "housing" as const, disputeStory: "Landlord problem" } },
      "not sure",
    );
    assert.strictEqual(out.state.answers.nation, undefined);
    assert.strictEqual(out.state.phase, "free_services_tried");
  });
});

describe("strict filtering of untagged feeds", () => {
  test("a GOV.UK page with no coverage info is kept normally but dropped for NI/Scotland when strict", () => {
    const gov = { id: "x", name: "Tenancy deposit protection: Overview - GOV.UK", url: "https://www.gov.uk/tenancy-deposit-protection" };
    assert.strictEqual(filterByNation([gov], "northern_ireland").length, 1);
    assert.strictEqual(filterByNation([gov], "northern_ireland", { strict: true }).length, 0);
  });
});
