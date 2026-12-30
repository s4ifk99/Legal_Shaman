import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { groundChecklist, looksNonEnglishLatin } from "@/lib/cases/advisor-rules";

describe("advisor language support", () => {
  it("instructs the advocate turn path to reply in the user's language", () => {
    const route = readFileSync(join(process.cwd(), "app/api/cases/turn/route.ts"), "utf8");
    assert.match(route, /detect the language of the user's latest message/i);
    assert.match(route, /Keep UK service names/i);
    assert.match(route, /phone numbers/i);
  });

  it("instructs the legacy explain write path to reply in the user's language", () => {
    const write = readFileSync(join(process.cwd(), "lib/wiki/signpost-loop/write.ts"), "utf8");
    assert.match(write, /detect the language of the user's question/i);
    assert.match(write, /Keep UK service names/i);
  });

  it("instructs grounded synthesis prompts to reply in the user's language", () => {
    const syn = readFileSync(join(process.cwd(), "lib/llm/grounded-synthesis.ts"), "utf8");
    assert.match(syn, /detect the language of the user's question/i);
  });

  it("groundChecklist keeps non-English checklist steps against an English corpus", () => {
    assert.equal(looksNonEnglishLatin("Skontaktuj się z Citizens Advice"), true);
    const kept = groundChecklist({
      items: [
        "Skontaktuj się z Citizens Advice w sprawie zasiłku",
        "Contact a private Swiss detective for probate surveillance",
      ],
      groundingCorpus: [
        "Citizens Advice can explain Carer's Allowance.",
        "Mandatory reconsideration is the DWP challenge route.",
      ],
    });
    assert.ok(
      kept.some((item) => /Skontaktuj/i.test(item)),
      `expected Polish step kept, got: ${JSON.stringify(kept)}`,
    );
    assert.equal(
      kept.some((item) => /Swiss detective/i.test(item)),
      false,
    );
  });
});
