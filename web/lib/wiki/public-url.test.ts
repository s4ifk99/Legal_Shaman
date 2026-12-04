import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeWikiHref, wikiPagePublicPath } from "./public-url";

test("encodes parentheses in each wiki path segment", () => {
  const path = wikiPagePublicPath(
    "Areas/Courts and Disputes/Starting a Claim/How to appeal a County Court Judgment (CCJ)",
  );
  assert.equal(path.includes("("), false);
  assert.equal(path.includes(")"), false);
  assert.ok(path.includes("%28CCJ%29"));
});

test("repairs a markdown-truncated wiki href that was cut at ')'", () => {
  const href =
    "https://www.legalshaman.com/ask-the-shaman/wiki/Areas/Family%20and%20Relationships/Marriage%20and%20Cohabitation/What%20happens%20to%20household%20items%20and%20personal%20belongings%20after%20separation%20(not%20married";
  const next = normalizeWikiHref(href);
  assert.ok(next.includes("%28not%20married%29"));
  assert.ok(!next.endsWith("(not%20married"));
});
