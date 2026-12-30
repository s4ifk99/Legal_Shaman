import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const ROOT = join(process.cwd(), "data");
const DRAFTS_DIR = join(ROOT, "carers-drafts");
const EMBED_JSON = join(ROOT, "signposting-carers.json");

const URL_RE = /https?:\/\/[^\s\)\]"'<>]+/g;

function collectUrls(): string[] {
  const urls = new Set<string>();
  for (const name of readdirSync(DRAFTS_DIR)) {
    if (!/^\d{2}-.+\.md$/.test(name) && name !== "README.md" && name !== "index.json") continue;
    if (!name.endsWith(".md") && !name.endsWith(".json")) continue;
    const text = readFileSync(join(DRAFTS_DIR, name), "utf8");
    for (const match of text.matchAll(URL_RE)) {
      urls.add(match[0].replace(/[.,;:]+$/, ""));
    }
  }
  const embed = readFileSync(EMBED_JSON, "utf8");
  for (const match of embed.matchAll(URL_RE)) {
    urls.add(match[0].replace(/[.,;:]+$/, ""));
  }
  return [...urls].sort();
}

const BROWSER_UA =
  "Mozilla/5.0 (compatible; LegalShamanCarersLinkCheck/1.0; +https://www.legalshaman.com)";

async function probe(url: string): Promise<{ status: number; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": BROWSER_UA, accept: "text/html,application/xhtml+xml" },
    });
    // Some hosts reject HEAD; retry GET.
    if (res.status === 405 || res.status === 403 || res.status === 501 || res.status === 400) {
      res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: { "user-agent": BROWSER_UA, accept: "text/html,application/xhtml+xml" },
      });
    }
    return { status: res.status, finalUrl: res.url };
  } catch (err) {
    return { status: 0, finalUrl: String(err) };
  } finally {
    clearTimeout(timer);
  }
}

describe("carers draft and embed URLs", () => {
  it("every http(s) URL fails the suite on HTTP 404", async () => {
    const urls = collectUrls();
    assert.ok(urls.length >= 20, `expected many URLs, got ${urls.length}`);

    const notFound: string[] = [];
    const blockedOrUnreachable: string[] = [];
    const queue = [...urls];
    const workers = Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const url = queue.shift()!;
        const result = await probe(url);
        if (result.status === 404) {
          notFound.push(`${url} → 404 (${result.finalUrl})`);
        } else if (result.status === 0 || result.status >= 500) {
          blockedOrUnreachable.push(`${url} → ${result.status} (${result.finalUrl})`);
        } else if (result.status === 403 || result.status === 401) {
          // Bot / WAF blocks are not treated as missing pages; record for the log only.
          blockedOrUnreachable.push(`${url} → ${result.status} (WAF/auth; not counted as 404)`);
        }
      }
    });
    await Promise.all(workers);

    if (blockedOrUnreachable.length) {
      console.warn("Non-404 link probe notes:\n" + blockedOrUnreachable.join("\n"));
    }

    assert.deepEqual(notFound, [], `Carers URLs must not 404:\n${notFound.join("\n")}`);
  });
});
