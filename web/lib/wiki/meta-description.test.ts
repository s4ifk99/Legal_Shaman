import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clipWikiMetaDescription,
  wikiMetaDescription,
  WIKI_META_DESCRIPTION_MAX,
} from "./meta-description";

test("uses the explicit short description unchanged when it is short enough", () => {
  const meta =
    "Lost your lease? How to order an official copy from HM Land Registry online, what it shows, and what to do if the full lease isn't on file.";
  assert.equal(wikiMetaDescription({ metaDescription: meta, summary: "A very long summary. More." }), meta);
  assert.ok(meta.length <= WIKI_META_DESCRIPTION_MAX);
});

test("falls back to the first sentence of the summary, trimmed", () => {
  const summary =
    "If your **car is stolen**, tell the police and your insurer immediately and check to see if your policy covers the cost of a replacement vehicle plus many more words that would push a full article into the meta tag and make Google rewrite it because it is far too long to be a useful description for search.";
  const result = wikiMetaDescription({ summary });
  assert.ok(result);
  assert.ok(result.length <= WIKI_META_DESCRIPTION_MAX);
  assert.equal(result.includes("**"), false);
  assert.ok(result.startsWith("If your car is stolen"));
  assert.ok(!result.includes("far too long"));
});

test("clipWikiMetaDescription does not cut in the middle of a word", () => {
  const text = "A " + "word ".repeat(80) + "end.";
  const clipped = clipWikiMetaDescription(text);
  assert.ok(clipped.length <= WIKI_META_DESCRIPTION_MAX);
  assert.equal(clipped.endsWith(" "), false);
  assert.ok(!clipped.endsWith("wor"));
});
