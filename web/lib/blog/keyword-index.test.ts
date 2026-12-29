import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { displayLabel, letterForKey, parseIndexLetter } from "./shared";
import { extractKeywordsFromPage } from "./keyword-index";
import type { WikiPageIndex } from "@/lib/wiki/types";

function fakePage(partial: Partial<WikiPageIndex> & Pick<WikiPageIndex, "id" | "title">): WikiPageIndex {
  return {
    filePath: "",
    relativePath: `${partial.id}.md`,
    category: "Consumer Rights",
    summary: "",
    keyInformation: [],
    practicalGuidance: [],
    relatedConcepts: [],
    relatedOrganisations: [],
    sources: [],
    content: "",
    ...partial,
  };
}

describe("blog keyword index helpers", () => {
  it("maps letters and hashes for non-alpha keys", () => {
    assert.equal(letterForKey("parking"), "P");
    assert.equal(letterForKey("75 charge"), "#");
    assert.equal(parseIndexLetter("b"), "B");
    assert.equal(parseIndexLetter("#"), "#");
    assert.equal(parseIndexLetter("nope"), null);
  });

  it("formats display labels with sensible casing", () => {
    assert.equal(displayLabel("parking charge"), "Parking Charge");
    assert.equal(displayLabel("PCN appeal"), "PCN Appeal");
  });

  it("extracts title tokens, category, concepts, and drops stopwords", () => {
    const keys = extractKeywordsFromPage(
      fakePage({
        id: "Areas/Consumer Rights/example",
        title: "Private parking charge for a short hospital stay: who helps",
        category: "Driving and Parking",
        relatedConcepts: ["[[Parking Charge Notice]]", "POPLA"],
      }),
    );
    assert.ok(keys.includes("parking"));
    assert.ok(keys.includes("parking charge"));
    assert.ok(keys.includes("driving and parking"));
    assert.ok(keys.includes("parking charge notice"));
    assert.ok(keys.includes("popla"));
    assert.ok(!keys.includes("who"));
    assert.ok(!keys.includes("helps"));
    assert.ok(!keys.includes("for"));
  });
});
