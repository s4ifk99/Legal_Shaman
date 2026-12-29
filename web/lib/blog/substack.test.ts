import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isValidNewsletterEmail,
  normalizeNewsletterEmail,
  SUBSTACK_PUBLICATION_URL,
  substackSubscribeUrl,
} from "./substack";

describe("substack helpers", () => {
  it("points at the confirmed publication host", () => {
    assert.equal(SUBSTACK_PUBLICATION_URL, "https://legalshaman.substack.com");
  });

  it("validates and normalises emails", () => {
    assert.equal(isValidNewsletterEmail("  a@b.co "), true);
    assert.equal(isValidNewsletterEmail("not-an-email"), false);
    assert.equal(normalizeNewsletterEmail("  A@B.CO "), "a@b.co");
  });

  it("builds a prefilled Substack subscribe URL", () => {
    assert.equal(
      substackSubscribeUrl("Reader@Example.com"),
      "https://legalshaman.substack.com/subscribe?email=reader%40example.com",
    );
  });
});
