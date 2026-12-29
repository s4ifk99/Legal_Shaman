import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

describe("advisor language support", () => {
  it("instructs the advocate to reply in the user's language", () => {
    const route = readFileSync(join(process.cwd(), "app/api/cases/turn/route.ts"), "utf8");
    assert.match(route, /detect the language of the user's latest message/i);
    assert.match(route, /Keep UK service names/i);
    assert.match(route, /phone numbers/i);
  });
});
