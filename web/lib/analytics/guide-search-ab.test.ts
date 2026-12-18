import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import {
  GUIDE_SEARCH_AB,
  assignGuideSearchAb,
  buildGuideAskHref,
  fallbackHowWeHelpBullets,
  fallbackNextStepText,
  fnv1a32,
  guideTopicSearchDraft,
  parseGuideAbOverride,
} from "./guide-search-ab";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("guide search A/B assignment", () => {
  test("parseGuideAbOverride accepts preview aliases", () => {
    assert.equal(parseGuideAbOverride("control"), "control");
    assert.equal(parseGuideAbOverride("A"), "control");
    assert.equal(parseGuideAbOverride("variant"), "variant");
    assert.equal(parseGuideAbOverride("b"), "variant");
    assert.equal(parseGuideAbOverride("test"), "variant");
    assert.equal(parseGuideAbOverride("nope"), null);
  });

  test("fnv1a32 is stable for the same input", () => {
    assert.equal(fnv1a32("visitor-1"), fnv1a32("visitor-1"));
    assert.notEqual(fnv1a32("visitor-1"), fnv1a32("visitor-2"));
  });

  test("assignGuideSearchAb is sticky and roughly 50/50", () => {
    assert.equal(assignGuideSearchAb("same-id"), assignGuideSearchAb("same-id"));

    let control = 0;
    let variant = 0;
    for (let i = 0; i < 400; i += 1) {
      const v = assignGuideSearchAb(`visitor_${i}`);
      if (v === "control") control += 1;
      else variant += 1;
    }
    // Allow wide band; this is a smoke check, not a statistical proof.
    assert.ok(control > 120 && control < 280, `control=${control}`);
    assert.ok(variant > 120 && variant < 280, `variant=${variant}`);
    assert.equal(control + variant, 400);
  });

  test("guideTopicSearchDraft seeds the article topic without dashes", () => {
    const draft = guideTopicSearchDraft("Shared Driveways Common Problems & Your Rights");
    assert.match(draft, /^I need help with Shared Driveways/);
    assert.doesNotMatch(draft, /[—–]/);
  });

  test("buildGuideAskHref carries query and campaign tags", () => {
    const href = buildGuideAskHref({
      query: "I need help with shared driveways",
      guideId: "Areas/Neighbours/Shared Driveways",
      placement: "top",
    });
    assert.ok(href.startsWith("/ask-the-shaman?"));
    const params = new URLSearchParams(href.split("?")[1]);
    assert.equal(params.get("q"), "I need help with shared driveways");
    assert.equal(params.get("utm_campaign"), GUIDE_SEARCH_AB.experimentId);
    assert.equal(params.get("utm_content"), "top");
    assert.equal(params.get("from_guide"), "Areas/Neighbours/Shared Driveways");
  });

  test("fallback CTA copy stays signposting and dash free", () => {
    const bullets = fallbackHowWeHelpBullets("Shared driveways");
    assert.ok(bullets.length >= 3);
    const joined = bullets.join(" ");
    for (const line of bullets) {
      assert.doesNotMatch(line, /[—–]/);
    }
    assert.match(joined, /does not give legal advice/i);
    assert.doesNotMatch(joined, /\bgives legal advice\b/i);
    assert.match(joined, /England and Wales/);

    const next = fallbackNextStepText();
    assert.doesNotMatch(next, /[—–]/);
    assert.match(next, /Ask the Shaman/);
  });
});

describe("guide search A/B wiring", () => {
  test("wiki article mounts GuideSearchAb in top and bottom slots", () => {
    const src = readFileSync(
      join(root, "app/ask-the-shaman/wiki/[[...slug]]/page.tsx"),
      "utf8",
    );
    assert.match(src, /GuideSearchAb/);
    assert.match(src, /slot="top"/);
    assert.match(src, /slot="bottom"/);
    assert.match(src, /hasHowWeHelp/);
    assert.match(src, /hasNextStep/);
  });

  test("V3 Ask the Shaman prefills composer from q", () => {
    const page = readFileSync(join(root, "app/ask-the-shaman/page.tsx"), "utf8");
    const shell = readFileSync(join(root, "components/v3/ask-the-shaman-v3.tsx"), "utf8");
    const eye = readFileSync(join(root, "components/v3/third-eye-shell.tsx"), "utf8");
    const input = readFileSync(join(root, "components/v3/third-eye-input.tsx"), "utf8");
    assert.match(page, /initialQuery=\{initialQuery\}/);
    assert.match(shell, /initialQuery/);
    assert.match(eye, /initialValue=\{prefillQuery\}/);
    assert.match(eye, /Your question from the guide/);
    assert.match(eye, /ls_guide_ask_prefill/);
    assert.match(input, /initialValue/);
  });

  test("journey events include exposure and prompt click", () => {
    const src = readFileSync(join(root, "lib/analytics/journey-events.ts"), "utf8");
    assert.match(src, /guideSearchAbExposed:\s*"guide_search_ab_exposed"/);
    assert.match(src, /guideSearchPromptClicked:\s*"guide_search_prompt_clicked"/);
  });

  test("client experiment component uses PostHog kill switch key", () => {
    const src = readFileSync(join(root, "components/wiki/guide-search-ab.tsx"), "utf8");
    const helpers = readFileSync(join(root, "lib/analytics/guide-search-ab.ts"), "utf8");
    assert.match(helpers, /flagKey:\s*"guide-search-ab"/);
    assert.match(helpers, /queryParam:\s*"guide_ab"/);
    assert.match(src, /GUIDE_SEARCH_AB\.flagKey/);
    assert.match(src, /GUIDE_SEARCH_AB\.queryParam/);
    assert.match(src, /isFeatureEnabled/);
    assert.match(src, /data-guide-search-ab="variant"/);
  });
});
