/** Run with: npx tsx --test lib/solicitors/__tests__/uk-location.test.ts */
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import {
  clearUkLocationCache,
  parseLocationHint,
  pickBestPlace,
  resolveUkOrigin,
  type Fetcher,
} from "../uk-location";

describe("parseLocationHint", () => {
  test("full postcodes, any spacing/case", () => {
    for (const t of ["TN1 1AA", "tn11aa", "near TN1 1AA", "I live in tn1 1aa"]) {
      const p = parseLocationHint(t);
      assert.equal(p?.kind, "postcode", t);
      assert.equal((p as { postcode: string }).postcode, "TN1 1AA");
    }
  });
  test("outward codes", () => {
    for (const t of ["E1", "m1", "CF10", "LD1", "SW1A", "near E1"]) {
      assert.equal(parseLocationHint(t)?.kind, "outcode", t);
    }
    assert.equal((parseLocationHint("m1") as { outcode: string }).outcode, "M1");
  });
  test("town names are places, not firm-name searches", () => {
    const tw = parseLocationHint("Tunbridge Wells");
    assert.equal(tw?.kind, "place");
    assert.equal((tw as { name: string }).name, "Tunbridge Wells");
    const ll = parseLocationHint("I live in Llandrindod Wells, Powys");
    assert.equal(ll?.kind, "place");
    assert.equal((ll as { name: string }).name, "Llandrindod Wells");
    assert.equal((ll as { context: string }).context, "Powys");
  });
  test("empty / nonsense", () => {
    assert.equal(parseLocationHint(""), null);
    assert.equal(parseLocationHint("   "), null);
    assert.equal(parseLocationHint("in the"), null);
  });
});

describe("pickBestPlace", () => {
  const rows = [
    { name_1: "Nine Wells", local_type: "Hamlet", country: "Wales", latitude: 51.88, longitude: -5.21 },
    { name_1: "Wells Green", local_type: "Suburban Area", country: "England", latitude: 53.07, longitude: -2.46 },
    { name_1: "Llanwrtyd Wells", local_type: "Town", country: "Wales", latitude: 52.1, longitude: -3.63 },
    { name_1: "Wells", local_type: "City", country: "England", latitude: 51.2, longitude: -2.64 },
  ];
  test("bare 'Wells' resolves to the city Wells, not look-alikes", () => {
    assert.equal(pickBestPlace(rows, "Wells")?.name_1, "Wells");
  });
  test("'Tunbridge Wells' matches 'Royal Tunbridge Wells'", () => {
    const r = pickBestPlace(
      [...rows, { name_1: "Royal Tunbridge Wells", local_type: "Town", country: "England", latitude: 51.13, longitude: 0.26 }],
      "Tunbridge Wells",
    );
    assert.equal(r?.name_1, "Royal Tunbridge Wells");
  });
  test("no loose substring matches", () => {
    assert.equal(pickBestPlace(rows.slice(0, 2), "Wells"), null);
  });
  test("'Newcastle' → 'Newcastle upon Tyne'", () => {
    const r = pickBestPlace(
      [
        { name_1: "Newcastle Emlyn", local_type: "Town", country: "Wales", latitude: 52.04, longitude: -4.47 },
        { name_1: "Newcastle upon Tyne", local_type: "City", country: "England", latitude: 54.97, longitude: -1.61 },
      ],
      "Newcastle",
    );
    assert.equal(r?.name_1, "Newcastle upon Tyne");
  });
  test("context disambiguates", () => {
    const r = pickBestPlace(
      [
        { name_1: "Newport", local_type: "City", country: "Wales", region: "Wales", latitude: 51.58, longitude: -3.0 },
        { name_1: "Newport", local_type: "Town", country: "England", region: "South East", county_unitary: "Isle of Wight", latitude: 50.7, longitude: -1.29 },
      ],
      "Newport",
      "Isle of Wight",
    );
    assert.equal(r?.country, "England");
  });
});

function fakeFetcher(routes: Record<string, { status: number; json: unknown } | null>) {
  const calls: string[] = [];
  const f: Fetcher = async (url) => {
    calls.push(url);
    for (const [k, v] of Object.entries(routes)) if (url.includes(k)) return v;
    return { status: 404, json: { status: 404 } };
  };
  return { f, calls };
}

describe("resolveUkOrigin", () => {
  beforeEach(() => clearUkLocationCache());

  test("postcode lookup is cached", async () => {
    const { f, calls } = fakeFetcher({
      "/postcodes/TN12AA": { status: 200, json: { result: { latitude: 51.13, longitude: 0.26, country: "England" } } },
    });
    const a = await resolveUkOrigin("TN1 2AA", { fetcher: f });
    const b = await resolveUkOrigin("tn1 2aa", { fetcher: f });
    assert.equal(a?.kind, "postcode");
    assert.equal(b?.lat, 51.13);
    assert.equal(calls.length, 1, "second lookup must come from cache");
  });

  test("retired postcode (TN1 1AA) still resolves via terminated coordinates", async () => {
    const { f } = fakeFetcher({
      "/postcodes/TN11AA": { status: 404, json: { status: 404, terminated: { latitude: 51.129304, longitude: 0.260963 } } },
    });
    const o = await resolveUkOrigin("TN1 1AA", { fetcher: f });
    assert.ok(o);
    assert.equal(o.approximate, true);
    assert.ok(Math.abs(o.lat - 51.1293) < 1e-3);
  });

  test("unknown postcode falls back to its outward code", async () => {
    const { f } = fakeFetcher({
      "/postcodes/": { status: 404, json: { status: 404 } },
      "/outcodes/LD1": { status: 200, json: { result: { latitude: 52.26, longitude: -3.37, country: ["Wales"] } } },
    });
    const o = await resolveUkOrigin("LD1 5ZZ", { fetcher: f });
    assert.equal(o?.country, "Wales");
    assert.equal(o?.approximate, true);
  });

  test("outward codes and towns", async () => {
    const { f } = fakeFetcher({
      "/outcodes/E1": { status: 200, json: { result: { latitude: 51.517, longitude: -0.059, country: ["England"] } } },
      "/places?q=Tunbridge": {
        status: 200,
        json: { result: [{ name_1: "Royal Tunbridge Wells", local_type: "Town", country: "England", latitude: 51.133, longitude: 0.2635 }] },
      },
    });
    assert.equal((await resolveUkOrigin("E1", { fetcher: f }))?.kind, "outcode");
    const tw = await resolveUkOrigin("Tunbridge Wells", { fetcher: f });
    assert.equal(tw?.kind, "place");
    assert.equal(tw?.label, "Tunbridge Wells");
  });

  test("unrecognised place → null, and a network failure is not cached as 'not found'", async () => {
    let down = true;
    const calls: string[] = [];
    const f: Fetcher = async (url) => {
      calls.push(url);
      if (down) return null;
      return { status: 200, json: { result: [{ name_1: "Leeds", local_type: "City", country: "England", latitude: 53.8, longitude: -1.55 }] } };
    };
    assert.equal(await resolveUkOrigin("Leeds", { fetcher: f }), null);
    down = false;
    const o = await resolveUkOrigin("Leeds", { fetcher: f });
    assert.equal(o?.kind, "place");
    assert.equal(calls.length, 2);

    const { f: f2 } = fakeFetcher({ "/places?q=Xyzzyville": { status: 200, json: { result: null } } });
    assert.equal(await resolveUkOrigin("Xyzzyville", { fetcher: f2 }), null);
  });
});
