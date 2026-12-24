import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  barristerMatchesAreas,
  bsbAreasForDisputeKind,
  bsbAreasForFlags,
  bsbAreasForMatter,
  BSB_DIRECT_ACCESS_AREAS,
} from "@/lib/direct-access/practice-areas";

describe("direct-access practice areas", () => {
  it("exposes the 28 BSB tags", () => {
    assert.equal(BSB_DIRECT_ACCESS_AREAS.length, 28);
    assert.ok(BSB_DIRECT_ACCESS_AREAS.includes("Crime"));
    assert.ok(BSB_DIRECT_ACCESS_AREAS.includes("Family - children"));
  });

  it("maps matter types onto BSB tags", () => {
    assert.deepEqual(bsbAreasForMatter("employment"), [
      "Employment",
      "Professional discipline",
    ]);
    assert.ok(bsbAreasForMatter("housing").includes("Landlord & tenant (residential)"));
    assert.deepEqual(bsbAreasForMatter("immigration"), ["Immigration"]);
  });

  it("maps dispute kinds onto BSB tags", () => {
    assert.ok(bsbAreasForDisputeKind("divorce").includes("Family - children"));
    assert.ok(bsbAreasForDisputeKind("debt").includes("Insolvency"));
  });

  it("collects flags into BSB tags", () => {
    const areas = bsbAreasForFlags(
      {
        wantEmployment: true,
        wantHousing: false,
        wantImmigration: false,
        wantConsumer: false,
        wantCar: false,
        wantMotoring: false,
        wantDefamation: false,
        wantFamily: false,
        wantDebt: false,
        wantPersonalInjury: false,
        wantLitigation: false,
        wantCrime: false,
      },
      "employment",
    );
    assert.ok(areas.includes("Employment"));
  });

  it("matches barrister areas case-insensitively", () => {
    assert.equal(
      barristerMatchesAreas(["Crime", "Public Law"], ["crime"]),
      true,
    );
    assert.equal(
      barristerMatchesAreas(["Employment"], ["Immigration"]),
      false,
    );
  });
});
