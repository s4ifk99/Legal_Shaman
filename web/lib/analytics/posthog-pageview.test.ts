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
  assert.match(cards, /landingDirectoryClick/);
  assert.match(cards, /category:\s*section\.title/);
  assert.doesNotMatch(landing, /landingDirectoryClick/);
  assert.match(landing, /landingBlogClick/);
});

test("V3 Ask the Shaman emits b2c_search_started on first submit", () => {
  const shell = readFileSync(join(root, "components/v3/third-eye-shell.tsx"), "utf8");
  assert.match(shell, /b2cSearchStarted/);
  assert.match(shell, /isFirstSearch/);
});
