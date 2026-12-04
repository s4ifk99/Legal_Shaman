/** Run with: npx tsx --test lib/solicitors/__tests__/nearby.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import {
  buildNearbyFilter,
  distanceBlurb,
  findNearbyFirms,
  LOCAL_RADIUS_MILES,
  locationNotice,
  refineCandidates,
  type NearbySearchFn,
} from "../nearby";
import { distanceMiles } from "@/lib/search/location";

const TN1 = { lat: 51.1293, lng: 0.261 };
const TELFORD = { lat: 52.676, lng: -2.449 };
const PRESTON = { lat: 53.759, lng: -2.699 };

let n = 0;
const doc = (name: string, at: { lat: number; lng: number }, over: Record<string, unknown> = {}) => ({
  id: `sra:${100000 + ++n}`,
  sraId: String(100000 + n),
  title: name,
  country: "England",
  practiceAreas: ["Landlord and Tenant"],
  city: "Somewhere",
  postcode: "AB1 2CD",
  phone: "01234 567890",
  locationPoint: [at.lat, at.lng],
  searchText: `${name}\nYES\naddress`,
  ...over,
});

describe("refineCandidates", () => {
  test("ranks by real distance, not alphabetically", () => {
    const docs = [
      doc("Alpha Telford Law", TELFORD),
      doc("Zeta Tunbridge Law", { lat: 51.13, lng: 0.27 }),
      doc("Beta Preston Law", PRESTON),
    ];
    const out = refineCandidates(docs, TN1, false);
    assert.deepEqual(out.map((f) => f.name), ["Zeta Tunbridge Law", "Alpha Telford Law", "Beta Preston Law"]);
    assert.ok(out[0].isLocal && !out[1].isLocal && !out[2].isLocal);
    assert.ok(Math.abs(out[1].distanceMiles - distanceMiles(TN1, TELFORD)) < 0.01);
  });

  test("drops non-firms, unauthorised bodies and docs without coordinates; dedupes", () => {
    const docs = [
      doc("Real Law LLP", { lat: 51.13, lng: 0.27 }, { postcode: "TN1 1AA" }),
      doc("Real Law Limited", { lat: 51.13, lng: 0.27 }, { postcode: "TN1 1AB" }), // same firm, name variant
      doc("ALDERNEY GAMBLING CONTROL COMMISSION", { lat: 49.7, lng: -2.2 }, { country: "Guernsey", searchText: "no flag" }),
      doc("Linton Park plc", { lat: 51.2, lng: 0.3 }, { searchText: "Linton Park plc\nsomewhere" }),
      doc("No Coords Law", TN1, { locationPoint: undefined }),
    ];
    const out = refineCandidates(docs, TN1, false);
    assert.equal(out.length, 1);
    assert.match(out[0].name, /^Real Law/);
  });

  test("legal-aid rows (one per category) merge into one provider", () => {
    const base = { entityType: "legal_aid_provider", legalAid: true, searchText: "", postcode: "TN9 1BX" };
    const docs = [
      doc("Main Nickolls LLP", { lat: 51.19, lng: 0.27 }, { ...base, practiceAreas: ["Family", "Housing"] }),
      doc("Main Nickolls LLP", { lat: 51.19, lng: 0.27 }, { ...base, practiceAreas: ["Crime"], phone: "" }),
      doc("Berry & Lamberts Solicitors", { lat: 51.13, lng: 0.26 }, { ...base, postcode: "TN1 1JA", practiceAreas: ["Family"] }),
    ];
    const out = refineCandidates(docs, TN1, true);
    assert.equal(out.length, 2);
    assert.equal(out[0].name, "Berry & Lamberts Solicitors");
    const mn = out.find((f) => f.name === "Main Nickolls LLP")!;
    assert.ok(mn.workArea.includes("Family") && mn.workArea.includes("Crime"));
  });
});

describe("findNearbyFirms", () => {
  test("widens the radius only as needed and reports honestly when nothing is local", async () => {
    const radii: number[] = [];
    const search: NearbySearchFn = async ({ radiusMiles }) => {
      radii.push(radiusMiles);
      // Only far-away firms exist, visible once the radius reaches 200 miles.
      return radiusMiles >= 200
        ? [doc("Peterborough Law", { lat: 52.57, lng: -0.24 }), doc("Telford Law", TELFORD), doc("Preston Law", PRESTON)]
        : [];
    };
    const r = await findNearbyFirms({ origin: TN1, practiceAreas: ["Landlord and Tenant"], legalAidOnly: false, limit: 5, search: search });
    assert.deepEqual(radii, [10, 25, 50, 100, 200]);
    assert.equal(r.localCount, 0);
    assert.ok(r.nearestMiles! > LOCAL_RADIUS_MILES);
    // nearest first (Peterborough < Telford < Preston from Tunbridge Wells)
    assert.deepEqual(r.firms.map((f) => f.name), ["Peterborough Law", "Telford Law", "Preston Law"]);

    const notice = locationNotice(r, "TN1 1AA")!;
    assert.match(notice, /couldn't find a matching firm within 15 miles of TN1 1AA/);
    assert.match(notice, /nearest we found are about \d+ miles away/);
    for (const f of r.firms) {
      const blurb = distanceBlurb(f, "TN1 1AA");
      assert.ok(!/local match/i.test(blurb), `far firm mislabelled: ${blurb}`);
      assert.match(blurb, /Not local — \d+ miles from TN1 1AA/);
    }
  });

  test("stops at the first radius that fills the page and labels local firms as local", async () => {
    const radii: number[] = [];
    const search: NearbySearchFn = async ({ radiusMiles }) => {
      radii.push(radiusMiles);
      return [1, 2, 3, 4, 5].map((i) => doc(`Local Firm ${i}`, { lat: 51.13 + i * 0.01, lng: 0.26 }));
    };
    const r = await findNearbyFirms({ origin: TN1, practiceAreas: [], legalAidOnly: false, limit: 5, search });
    assert.deepEqual(radii, [10]);
    assert.equal(r.localCount, 5);
    assert.match(distanceBlurb(r.firms[0], "Tunbridge Wells"), /^Local match — .* from Tunbridge Wells/);
    assert.match(locationNotice(r, "Tunbridge Wells")!, /all within 15 miles of Tunbridge Wells/);
  });

  test("mixed local and distant firms are called out", async () => {
    const search: NearbySearchFn = async () => [doc("Near Law", { lat: 51.13, lng: 0.27 }), doc("Far Law", PRESTON)];
    const r = await findNearbyFirms({ origin: TN1, practiceAreas: [], legalAidOnly: false, limit: 5, ladder: [10], search });
    assert.equal(r.localCount, 1);
    assert.match(locationNotice(r, "TN1 1AA")!, /Only 1 matching firm is within 15 miles of TN1 1AA/);
  });

  test("paging: offset skips earlier results", async () => {
    const search: NearbySearchFn = async () => [1, 2, 3, 4].map((i) => doc(`Firm ${i}`, { lat: 51.13 + i * 0.01, lng: 0.26 }));
    const r = await findNearbyFirms({ origin: TN1, practiceAreas: [], legalAidOnly: false, limit: 2, offset: 2, ladder: [10], search });
    assert.deepEqual(r.firms.map((f) => f.name), ["Firm 3", "Firm 4"]);
  });
});

describe("distance wording", () => {
  test("a firm just outside the local radius is never shown as 'Not local — 15 miles'", () => {
    const b = distanceBlurb({ distanceMiles: 15.2, isLocal: false, postcode: "ME15 6LP" }, "TN1 1AA");
    assert.equal(b, "Not local — 16 miles from TN1 1AA (ME15 6LP)");
    const l = distanceBlurb({ distanceMiles: 14.6, isLocal: true, postcode: "ME15 6LP" }, "TN1 1AA");
    assert.equal(l, "Local match — 15 miles from TN1 1AA (ME15 6LP)");
    assert.match(distanceBlurb({ distanceMiles: 9.98, isLocal: true, postcode: "" }, "E1"), /— 10 miles from E1$/);
    assert.match(distanceBlurb({ distanceMiles: 0.04, isLocal: true, postcode: "" }, "E1"), /under 0\.1 miles/);
  });
});

describe("buildNearbyFilter", () => {
  test("solicitors: SRA orgs, geo radius in miles, practice areas — no legalAid clause", () => {
    const f = buildNearbyFilter({ lat: 51.1293, lng: 0.261, radiusMiles: 25, practiceAreas: ["Family Law"], legalAidOnly: false });
    assert.equal(f, "entityType:=`sra_organisation` && locationPoint:(51.12930, 0.26100, 25 mi) && practiceAreas:=[`Family Law`]");
  });
  test("legal aid: provider entity types only", () => {
    const f = buildNearbyFilter({ lat: 51, lng: 0, radiusMiles: 10, practiceAreas: [], legalAidOnly: true });
    assert.match(f, /^legalAid:=true && entityType:=\[`legal_aid_provider`,`law_centre`\] && locationPoint:\(/);
    assert.ok(!f.includes("practiceAreas"));
  });
});
