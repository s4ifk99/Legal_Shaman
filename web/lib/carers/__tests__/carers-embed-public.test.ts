import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  carersEmbedFooterHtml,
  carersEmbedFooterLinks,
  isCarersDraftOrPreviewHref,
} from "@/lib/carers/embed-public-links";
import { buildCarersCategories } from "@/lib/signpost/carers-categories";

describe("carers embed public links", () => {
  it("footer HTML has no ?preview= or /carers draft links when hub is unpublished", () => {
    const prev = process.env.CARERS_HUB_PUBLIC;
    try {
      delete process.env.CARERS_HUB_PUBLIC;
      const html = carersEmbedFooterHtml({ hubPublic: false });
      assert.equal(html.includes("?preview="), false);
      assert.equal(html.includes("&preview="), false);
      assert.equal(/https?:\/\/[^"'>\s]*\/carers(\/|\?|"|'|>|\s|$)/i.test(html), false);
      assert.match(html, /ask-the-shaman\/wiki\//i);
      assert.match(html, /Powered by Legal Shaman/);

      for (const link of carersEmbedFooterLinks({ hubPublic: false })) {
        assert.equal(
          isCarersDraftOrPreviewHref(link.href),
          false,
          `unexpected draft/preview href: ${link.href}`,
        );
      }
    } finally {
      if (prev === undefined) delete process.env.CARERS_HUB_PUBLIC;
      else process.env.CARERS_HUB_PUBLIC = prev;
    }
  });

  it("allows /carers hub link only when hubPublic is true (still no preview query)", () => {
    const links = carersEmbedFooterLinks({ hubPublic: true });
    const hub = links.find((l) => /\/carers\/?$/.test(new URL(l.href).pathname));
    assert.ok(hub, "expected carers hub link when published");
    assert.equal(hub!.href.includes("?preview="), false);
    assert.equal(hub!.href.includes("&preview="), false);
    assert.match(hub!.href, /\/carers\/?$/);
  });

  it("widget source does not hardcode draft hub or preview links", () => {
    const src = readFileSync(
      join(process.cwd(), "components/signpost/carers-signpost-widget.tsx"),
      "utf8",
    );
    assert.equal(src.includes("?preview="), false);
    assert.equal(src.includes("/carers?"), false);
    assert.equal(src.includes("Carers hub drafts"), false);
    assert.match(src, /carersEmbedFooterLinks/);
  });

  it("embed page passes hubPublic from carersHubPublic()", () => {
    const src = readFileSync(
      join(process.cwd(), "app/embed/signpost/carers/page.tsx"),
      "utf8",
    );
    assert.match(src, /carersHubPublic/);
    assert.match(src, /hubPublic=\{carersHubPublic\(\)\}/);
  });

  it("category service links never point at /carers drafts", () => {
    for (const region of ["national", "dorset", "bcp"] as const) {
      const blob = JSON.stringify(buildCarersCategories(region));
      assert.equal(blob.includes("/carers?"), false);
      assert.equal(blob.includes("?preview="), false);
      assert.equal(/legalshaman\.com\/carers(\/|"|,)/i.test(blob), false);
    }
  });

  it("uses Help & Care display name for Dorset service", () => {
    const categories = buildCarersCategories("dorset");
    assert.match(categories[0]?.links[0]?.label ?? "", /Help & Care/);
    assert.equal((categories[0]?.links[0]?.label ?? "").includes("Help and Care"), false);
  });
});
