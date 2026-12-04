/** Run with: npx tsx --test lib/solicitors/__tests__/legal-aid-area.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import {
  AREA_CATEGORIES,
  categoriesForAreas,
  detectAreasInText,
  detectLegalAidAreas,
  looksLikeMediationService,
} from "../legal-aid-area";

const areasOf = (story: string, kind: Parameters<typeof detectLegalAidAreas>[0]["kind"] = "general") =>
  detectLegalAidAreas({ kind, story }).areas;

describe("area → directory category slugs", () => {
  test("the six requested mappings", () => {
    assert.deepStrictEqual(AREA_CATEGORIES.immigration, ["immigration-asylum"]);
    assert.deepStrictEqual(AREA_CATEGORIES.police, ["human-rights"]);
    assert.deepStrictEqual(AREA_CATEGORIES.discrimination, ["discrimination"]);
    assert.deepStrictEqual(AREA_CATEGORIES.modern_slavery, ["modern-slavery"]);
    assert.deepStrictEqual(AREA_CATEGORIES.family, ["family-law"]);
    assert.deepStrictEqual(AREA_CATEGORIES.crime, ["criminal-defence"]);
  });
  test("no area maps to family-mediation", () => {
    for (const cats of Object.values(AREA_CATEGORIES)) assert.ok(!cats.includes("family-mediation"));
  });
});

describe("detecting the area of law", () => {
  test("asylum / immigration stories (kind general) → immigration-asylum", () => {
    const a = areasOf("My asylum application was refused and I need an immigration solicitor");
    assert.deepStrictEqual(a, ["immigration"]);
    assert.deepStrictEqual(categoriesForAreas(a), ["immigration-asylum"]);
  });
  test("a claim against the police → human-rights, not crime", () => {
    const a = areasOf("I want to bring a claim against the police for wrongful arrest and assault");
    assert.deepStrictEqual(a, ["police"]);
    assert.deepStrictEqual(categoriesForAreas(a), ["human-rights"]);
  });
  test("being charged is criminal defence", () => {
    assert.deepStrictEqual(areasOf("I was arrested and charged with assault, my first hearing is at the magistrates"), ["crime"]);
  });
  test("discrimination, also under the employment kind", () => {
    assert.deepStrictEqual(areasOf("My employer discriminated against me because of my disability", "employment"), ["discrimination"]);
  });
  test("modern slavery is not immigration", () => {
    const a = areasOf("I was trafficked here and forced to work with no pay");
    assert.ok(a.includes("modern_slavery"));
    assert.ok(!a.includes("immigration"));
  });
  test("family: kind divorce and story-only", () => {
    assert.deepStrictEqual(areasOf("anything", "divorce"), ["family"]);
    assert.deepStrictEqual(areasOf("I need a family solicitor for child arrangements"), ["family"]);
  });
  test("an explicit area beats the story; unknown areas are ignored", () => {
    assert.deepStrictEqual(detectLegalAidAreas({ kind: "general", story: "divorce", area: "immigration" }).areas, ["immigration"]);
    assert.strictEqual(detectLegalAidAreas({ kind: "general", story: "hello", area: "nonsense" }).basis, "none");
  });
  test("nothing recognisable → no area (caller falls back, and says so)", () => {
    assert.deepStrictEqual(areasOf("I have a problem and need help"), []);
    assert.deepStrictEqual(detectAreasInText(""), []);
  });
  test("existing kinds still map: housing, debt, benefits", () => {
    assert.deepStrictEqual(areasOf("x", "housing"), ["housing"]);
    assert.deepStrictEqual(areasOf("x", "debt"), ["debt"]);
    assert.deepStrictEqual(areasOf("x", "benefits"), ["benefits"]);
  });
});

describe("mediation services are not solicitors", () => {
  test("by name", () => {
    assert.ok(looksLikeMediationService("Kent Family Mediation Service"));
    assert.ok(looksLikeMediationService("National Family Mediation"));
    assert.ok(!looksLikeMediationService("Gouldingays Family Law & Mediation Limited"));
    assert.ok(!looksLikeMediationService("Berry & Lamberts Solicitors"));
  });
});
