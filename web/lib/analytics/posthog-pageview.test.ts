import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("PostHog init disables automatic pageviews so PostHogPageView is the only source", () => {
  const src = readFileSync(
    join(root, "components/analytics/posthog-provider.tsx"),
    "utf8",
  );
  assert.match(src, /capture_pageview:\s*false/);
  assert.doesNotMatch(src, /capture_pageview:\s*["']history_change["']/);
  assert.match(src, /posthog\.capture\(\s*["']\$pageview["']/);
  assert.match(src, /capture_pageleave:\s*true/);
});

test("landing directory click is on category cards; blog uses landing_blog_click", () => {
  const cards = readFileSync(join(root, "components/category-cards.tsx"), "utf8");
  const landing = readFileSync(join(root, "components/v3/landing-shell.tsx"), "utf8");
  const professions = readFileSync(
    join(root, "components/v3/landing-profession-searches.tsx"),
    "utf8",
  );
  assert.match(cards, /landingDirectoryClick/);
  assert.match(cards, /category:\s*section\.title/);
  assert.doesNotMatch(landing, /landingDirectoryClick/);
  assert.match(landing, /landingBlogClick/);
  assert.match(landing, /LandingProfessionSearches/);
  assert.match(professions, /landingDirectoryClick/);
  assert.match(professions, /\/direct-access-barristers/);
  assert.match(professions, /\/category\/family-mediation/);
  assert.match(professions, /action=["']\/search["']/);
  assert.match(professions, /action=["']\/mediation["']/);
  assert.match(professions, /action=["']\/notaries-public["']/);
  assert.match(professions, /name=["']location["']/);
  assert.match(professions, /name=["']practiceArea["']/);
  assert.match(professions, /name=["']area["']/);
  assert.match(professions, /name=["']service["']/);
  assert.match(professions, /MEDIATION_DIRECTORY_AREAS/);
  assert.match(professions, /BSB_DIRECT_ACCESS_AREAS/);
  assert.match(professions, /SOLICITOR_DIRECTORY_AREAS/);
  assert.match(professions, /NOTARY_PUBLIC_SERVICES/);
  assert.match(professions, /Notaries Public/);
  assert.match(professions, /sm:grid-cols-2/);
});

test("V3 Ask the Shaman emits b2c_search_started on first submit", () => {
  const shell = readFileSync(join(root, "components/v3/third-eye-shell.tsx"), "utf8");
  assert.match(shell, /b2cSearchStarted/);
  assert.match(shell, /isFirstSearch/);
});

test("guide search A/B registers exposure and prompt click journey events", () => {
  const events = readFileSync(join(root, "lib/analytics/journey-events.ts"), "utf8");
  const ab = readFileSync(join(root, "components/wiki/guide-search-ab.tsx"), "utf8");
  assert.match(events, /guide_search_ab_exposed/);
  assert.match(events, /guide_search_prompt_clicked/);
  assert.match(ab, /guideSearchAbExposed/);
  assert.match(ab, /guideSearchPromptClicked/);
  assert.match(ab, /posthog\.register/);
});
