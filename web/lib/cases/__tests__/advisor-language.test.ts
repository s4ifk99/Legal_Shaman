import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const cwd = process.cwd();

function read(rel: string): string {
  return readFileSync(join(cwd, rel), "utf8");
}

describe("advisor language support", () => {
  it("instructs the advocate turn to reply in the user's language", () => {
    const route = read("app/api/cases/turn/route.ts");
    assert.match(route, /detect the language of the user's latest message/i);
    assert.match(route, /Keep UK service names/i);
    assert.match(route, /phone numbers/i);
  });

  it("instructs grounded synthesis paths to reply in the user's language", () => {
    const synth = read("lib/llm/grounded-synthesis.ts");
    assert.match(synth, /detect the language of the user's question/i);
    assert.match(synth, /Keep UK service names/i);
  });

  it("instructs signpost-loop write to reply in the user's language", () => {
    const write = read("lib/wiki/signpost-loop/write.ts");
    assert.match(write, /detect the language of the user's question/i);
    assert.match(write, /Keep UK service names/i);
  });

  it("instructs overviewAnswer to reply in the user's language", () => {
    const overview = read("lib/coherence/overviewAnswer.ts");
    assert.match(overview, /detect the language of the user's latest CASE FILE/i);
    assert.match(overview, /Keep UK service names/i);
  });

  it("carers ask helper requires reply in the user's language", () => {
    const ask = read("lib/carers/ask.ts");
    assert.match(ask, /Detect the language of the user's message/i);
    assert.match(ask, /reply in that same language/i);
  });
});
