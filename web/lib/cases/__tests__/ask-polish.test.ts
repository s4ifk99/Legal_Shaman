/**
 * Ask the Shaman / SIA polish guards: greeting, titles, admin label, free chat upload.
 * Run with: tsx --test lib/cases/__tests__/ask-polish.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { createAdvocateWelcome } from "../advocate-flow";
import { createInitialFlow } from "../flow";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("ask polish", () => {
  test("advocate welcome does not invite letter or photo upload", () => {
    const welcome = createAdvocateWelcome();
    const text = welcome.map((m) => m.text).join(" ");
    assert.match(text, /Tell me what happened in a sentence or two/i);
    assert.doesNotMatch(text, /upload a letter/i);
    assert.doesNotMatch(text, /or photo/i);
  });

  test("non-advocate welcome does not invite document upload", () => {
    const state = createInitialFlow(true, false);
    const text = state.messages.map((m) => m.text).join(" ");
    assert.doesNotMatch(text, /upload a letter/i);
    assert.doesNotMatch(text, /PCN, or photo/i);
  });

  test("free Ask the Shaman shell does not enable chat file upload", () => {
    const shell = readFileSync(join(root, "components/v3/third-eye-shell.tsx"), "utf8");
    assert.doesNotMatch(shell, /allowUpload/);
  });

  test("Ask the Shaman V3 is full viewport chat with previous chats near input, no chips or Latest guides", () => {
    const page = readFileSync(join(root, "app/ask-the-shaman/page.tsx"), "utf8");
    const shell = readFileSync(join(root, "components/v3/ask-the-shaman-v3.tsx"), "utf8");
    const eye = readFileSync(join(root, "components/v3/third-eye-shell.tsx"), "utf8");
    const history = readFileSync(join(root, "components/v3/chat-history-panel.tsx"), "utf8");
    assert.match(page, /<AskTheShamanV3 initialQuery=\{initialQuery\} \/>/);
    assert.doesNotMatch(page, /AskTheShamanV3 belowFold=\{<LatestGuides/);
    assert.doesNotMatch(shell, /belowFold/);
    assert.doesNotMatch(shell, /SimpleFooter/);
    assert.match(shell, /h-dvh max-h-dvh/);
    assert.match(eye, /ChatHistoryPanel/);
    assert.match(eye, /\/api\/chats/);
    assert.match(eye, /openPreviousChat/);
    assert.match(eye, /Previous chats/);
    assert.match(eye, /setHistoryOpen\(true\)/);
    assert.doesNotMatch(eye, /<aside/);
    assert.doesNotMatch(eye, /Quick reply options/);
    assert.doesNotMatch(eye, /quickRepliesForPhase/);
    assert.match(eye, /ls-ask-chat-width/);
    const globals = readFileSync(join(root, "app/globals.css"), "utf8");
    assert.match(globals, /\.ls-ask-chat-width/);
    assert.match(globals, /width: 72%/);
    assert.match(history, /Previous chats/);
    assert.match(history, /New chat/);
  });

  test("Ask the Shaman mic control is an icon button with aria-label", () => {
    const input = readFileSync(join(root, "components/v3/third-eye-input.tsx"), "utf8");
    assert.match(input, /from "lucide-react"/);
    assert.match(input, /<Mic /);
    assert.match(input, /aria-label=\{listening \? "Stop dictation" : "Dictate with microphone"\}/);
    assert.doesNotMatch(input, /\{listening \? "Stop" : "Mic"\}/);
    assert.match(input, /justify-end gap-1\.5/);
  });

  test("admin review queue heading uses SIA, not Case Manager", () => {
    const page = readFileSync(join(root, "app/admin/case-manager/page.tsx"), "utf8");
    assert.match(page, /SIA: review queue/);
    assert.doesNotMatch(page, /Case Manager: review queue/);
  });

  test("page titles do not hardcode | Legal Shaman (layout template appends it)", () => {
    const files = [
      "app/account/page.tsx",
      "app/privacy/page.tsx",
      "app/terms/page.tsx",
      "app/signpost/page.tsx",
      "app/signposting/page.tsx",
      "app/bookmarks/page.tsx",
      "app/legal-search/page.tsx",
      "app/maintenance/page.tsx",
      "app/embed/install/page.tsx",
      "app/category/[slug]/page.tsx",
      "app/lawyers/[id]/page.tsx",
      "app/oslaw/[subreddit]/page.tsx",
      "app/oslaw/topic/[slug]/page.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(root, rel), "utf8");
      assert.doesNotMatch(
        src,
        /title:\s*(?:`[^`]*\|\s*Legal Shaman`|"[^"]*\|\s*Legal Shaman")/,
        `${rel} still hardcodes | Legal Shaman in title`,
      );
    }
  });
});
