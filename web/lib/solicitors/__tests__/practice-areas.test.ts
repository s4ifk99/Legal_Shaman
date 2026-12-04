/** Run with: npx tsx --test lib/solicitors/__tests__/practice-areas.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import { legalAidLikelyOutOfScope, legalAidPracticeAreasFor, sraPracticeAreasFor, type PracticeFlags } from "../practice-areas";

const none: PracticeFlags = {
  wantCar: false, wantConsumer: false, wantHousing: false, wantEmployment: false, wantImmigration: false,
  wantMotoring: false, wantDefamation: false, wantFamily: false, wantDebt: false, wantPersonalInjury: false,
  wantLitigation: false, wantCrime: false,
};

describe("practice area mapping", () => {
  test("debt maps to debt / insolvency / consumer-credit — never commercial", () => {
    const sra = sraPracticeAreasFor({ ...none, wantDebt: true }, "debt");
    assert.ok(sra.includes("Debt") && sra.includes("Insolvency") && sra.includes("Consumer Law"));
    assert.ok(!sra.some((a) => /commercial/i.test(a)));
    const la = legalAidPracticeAreasFor({ ...none, wantDebt: true }, "debt");
    assert.ok(la.includes("Debt") && !la.some((a) => /commercial/i.test(a)));
  });
  test("family, housing, employment, immigration", () => {
    assert.deepEqual(sraPracticeAreasFor({ ...none, wantFamily: true }, "divorce"), ["Family Law"]);
    assert.deepEqual(sraPracticeAreasFor({ ...none, wantHousing: true }, "housing"), ["Landlord and Tenant"]);
    assert.ok(sraPracticeAreasFor({ ...none, wantEmployment: true }, "employment").includes("Employment Law"));
    assert.deepEqual(sraPracticeAreasFor({ ...none, wantImmigration: true }, null), ["Immigration Law"]);
  });
  test("general/neighbour never widens to commercial property or conveyancing", () => {
    const g = sraPracticeAreasFor({ ...none, wantLitigation: true }, "general");
    assert.ok(g.length > 3);
    assert.ok(!g.some((a) => /commercial|conveyancing|wills/i.test(a)));
    assert.ok(sraPracticeAreasFor({ ...none, wantLitigation: true }, "neighbour").includes("Neighbour Disputes"));
  });
  test("employment legal aid is flagged out of scope", () => {
    assert.equal(legalAidLikelyOutOfScope({ ...none, wantEmployment: true }), true);
    assert.equal(legalAidLikelyOutOfScope({ ...none, wantEmployment: true, wantHousing: true }), false);
  });
});
