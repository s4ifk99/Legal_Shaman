import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getDirectAccessDataset } from "@/lib/direct-access/dataset";
import { matchDirectAccessBarristers } from "@/lib/direct-access/match";
import { searchDirectAccessBarristers } from "@/lib/direct-access/search";

describe("direct-access dataset", () => {
  it("loads verified chambers and barristers", () => {
    const data = getDirectAccessDataset();
    assert.ok(data.barristersCount >= 3900);
    assert.ok(data.chambersCount >= 90);
    assert.equal(data.areasOfPractice.length, 28);
    assert.equal(data.barristers.length, data.barristersCount);
  });
});

describe("direct-access search", () => {
  it("filters by area of practice and paginates", () => {
    const page1 = searchDirectAccessBarristers({
      area: "Employment",
      page: 1,
      pageSize: 10,
    });
    assert.ok(page1.total > 10);
    assert.equal(page1.items.length, 10);
    assert.ok(page1.items.every((b) => b.areasOfPractice.includes("Employment")));
    assert.ok(page1.items.every((b) => b.chambers.website || b.chambers.contactUrl));
  });

  it("filters by conduct of litigation", () => {
    const result = searchDirectAccessBarristers({
      conductOfLitigation: true,
      pageSize: 50,
    });
    assert.ok(result.total > 0);
    assert.ok(result.items.every((b) => b.conductOfLitigation));
  });

  it("searches by chambers name", () => {
    const result = searchDirectAccessBarristers({
      q: "Garden Court",
      pageSize: 20,
    });
    assert.ok(result.total > 0);
    assert.ok(
      result.items.every((b) =>
        b.chambersName.toLowerCase().includes("garden court"),
      ),
    );
  });
});

describe("direct-access match", () => {
  it("returns employment barristers for an employment matter", () => {
    const hits = matchDirectAccessBarristers(
      { matterType: "employment", locationHint: "" },
      5,
    );
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => h.type === "Direct Access barrister"));
    assert.ok(
      hits.some((h) =>
        h.areasOfPractice.some((a) => /employment/i.test(a)),
      ),
    );
  });

  it("prefers local chambers when a location is given", () => {
    const hits = matchDirectAccessBarristers(
      { matterType: "crime", locationHint: "London" },
      5,
    );
    assert.ok(hits.length > 0);
    assert.ok(
      hits.every(
        (h) =>
          /london/i.test(h.city || "") ||
          /london/i.test(h.blurb) ||
          /no local chambers/i.test(h.blurb),
      ),
    );
  });
});
