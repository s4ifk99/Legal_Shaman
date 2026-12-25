import assert from "node:assert/strict";
import { describe, it, afterEach } from "node:test";

import {
  __resetNotariesPublicDatasetCacheForTests,
  __setNotariesPublicDatasetForTests,
  getNotariesPublicDataset,
  hasLocalNotariesPublicListings,
} from "@/lib/notaries-public/dataset";
import { NOTARY_OFFICIAL_REGISTERS } from "@/lib/notaries-public/registers";
import {
  NOTARY_PUBLIC_SERVICES,
  parseNotaryPublicService,
} from "@/lib/notaries-public/services";
import { searchNotariesPublic } from "@/lib/notaries-public/search";
import type { NotariesPublicDataset } from "@/lib/notaries-public/types";

afterEach(() => {
  __resetNotariesPublicDatasetCacheForTests();
});

describe("notaries-public seed", () => {
  it("loads an empty Faculty Office ready seed without fabricating names", () => {
    const data = getNotariesPublicDataset();
    assert.equal(data.notariesCount, 0);
    assert.equal(data.notaries.length, 0);
    assert.equal(data.status, "awaiting_faculty_office_spreadsheet");
    assert.equal(hasLocalNotariesPublicListings(), false);
    assert.ok(data.services.includes("apostille-legalisation"));
  });

  it("exposes official UK registers for signposting", () => {
    assert.ok(NOTARY_OFFICIAL_REGISTERS.some((r) => /facultyoffice/i.test(r.href)));
    assert.ok(NOTARY_OFFICIAL_REGISTERS.some((r) => /lawscot/i.test(r.href)));
    assert.ok(NOTARY_OFFICIAL_REGISTERS.some((r) => /lawsoc-ni/i.test(r.href)));
    assert.ok(NOTARY_OFFICIAL_REGISTERS.some((r) => /get-document-legalised/i.test(r.href)));
  });

  it("parses canonical notarial services", () => {
    assert.equal(NOTARY_PUBLIC_SERVICES.length, 6);
    assert.equal(parseNotaryPublicService("power-of-attorney"), "power-of-attorney");
    assert.equal(parseNotaryPublicService("nope"), "");
  });
});

describe("notaries-public search", () => {
  it("returns empty results while awaiting Faculty Office import", () => {
    const result = searchNotariesPublic({ location: "Leeds", service: "certified-copies" });
    assert.equal(result.total, 0);
    assert.equal(result.items.length, 0);
    assert.equal(result.hasLocalListings, false);
  });

  it("filters by location and service once listings are loaded", () => {
    const seeded: NotariesPublicDataset = {
      source: "test fixture",
      generatedAt: "2026-12-24",
      status: "ready",
      notariesCount: 2,
      services: NOTARY_PUBLIC_SERVICES.map((s) => s.id),
      notaries: [
        {
          id: "n-1",
          name: "Alex Example",
          practiceName: "Example Notaries",
          town: "Leeds",
          postcode: "LS1 1BA",
          phone: null,
          email: null,
          website: null,
          jurisdiction: "england-wales",
          services: ["apostille-legalisation", "certified-copies"],
          notes: null,
        },
        {
          id: "n-2",
          name: "Sam Other",
          practiceName: null,
          town: "Bristol",
          postcode: "BS1 4DJ",
          phone: null,
          email: null,
          website: null,
          jurisdiction: "england-wales",
          services: ["power-of-attorney"],
          notes: null,
        },
      ],
    };
    __setNotariesPublicDatasetForTests(seeded);

    const byLocation = searchNotariesPublic({ location: "Leeds" });
    assert.equal(byLocation.total, 1);
    assert.equal(byLocation.items[0]?.name, "Alex Example");
    assert.equal(byLocation.hasLocalListings, true);

    const byService = searchNotariesPublic({ service: "power-of-attorney" });
    assert.equal(byService.total, 1);
    assert.equal(byService.items[0]?.name, "Sam Other");
  });
});
