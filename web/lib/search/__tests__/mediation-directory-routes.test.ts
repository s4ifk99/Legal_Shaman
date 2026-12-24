import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mediationDirectoryHref,
  parseMediationDirectoryArea,
} from "@/lib/search/mediation-directory-routes";

test("family mediation routes to the family category with location", () => {
  assert.equal(
    mediationDirectoryHref("family", "Birmingham"),
    "/category/family-mediation?location=Birmingham",
  );
});

test("workplace mediation routes to employment search with location", () => {
  const href = mediationDirectoryHref("workplace", "Leeds");
  assert.match(href, /^\/search\?/);
  assert.match(href, /practiceArea=employment/);
  assert.match(href, /location=Leeds/);
  assert.match(href, /mediation=workplace/);
  assert.match(href, /q=workplace(\+|%20)mediation/);
});

test("civil and community routes do not use family-only listings", () => {
  const civil = mediationDirectoryHref("civil", "Manchester");
  const community = mediationDirectoryHref("community", "Bristol");
  assert.doesNotMatch(civil, /family-mediation/);
  assert.doesNotMatch(community, /family-mediation/);
  assert.match(civil, /practiceArea=consumer_small_claims/);
  assert.match(community, /practiceArea=neighbour_dispute/);
  assert.match(civil, /location=Manchester/);
  assert.match(community, /location=Bristol/);
});

test("unknown area falls back to family", () => {
  assert.equal(parseMediationDirectoryArea("nope"), "family");
  assert.equal(mediationDirectoryHref("", ""), "/category/family-mediation");
});
