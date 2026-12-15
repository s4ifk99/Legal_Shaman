import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldResetPosthogIdentity } from "./posthog-identity";
import { JOURNEY_EVENTS } from "./journey-events";

test("does not reset during initial auth check or for anonymous visitors", () => {
  assert.equal(
    shouldResetPosthogIdentity({
      authLoading: true,
      userPresent: false,
      wasIdentified: false,
    }),
    false,
  );
  assert.equal(
    shouldResetPosthogIdentity({
      authLoading: false,
      userPresent: false,
      wasIdentified: false,
    }),
    false,
  );
});

test("resets only after a previously identified user signs out", () => {
  assert.equal(
    shouldResetPosthogIdentity({
      authLoading: false,
      userPresent: false,
      wasIdentified: true,
    }),
    true,
  );
  assert.equal(
    shouldResetPosthogIdentity({
      authLoading: false,
      userPresent: true,
      wasIdentified: true,
    }),
    false,
  );
});

test("journey event names match PostHog goals and landing instrumentation", () => {
  assert.equal(JOURNEY_EVENTS.b2cSearchStarted, "b2c_search_started");
  assert.equal(JOURNEY_EVENTS.landingDirectoryClick, "landing_directory_click");
  assert.equal(JOURNEY_EVENTS.landingBlogClick, "landing_blog_click");
  assert.equal(JOURNEY_EVENTS.shamanPhaseChanged, "shaman_phase_changed");
});
