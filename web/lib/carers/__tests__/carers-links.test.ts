import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const URL_RE = /https?:\/\/[^\s)\]"'<>]+/g;
const TIMEOUT_MS = 20_000;
const UA =
  "Mozilla/5.0 (compatible; LegalShamanCarersLinkCheck/1.0; +https://www.legalshaman.com)";

function collectCarersUrls(): Map<string, string[]> {
  const root = process.cwd();
  const map = new Map<string, string[]>();
  const add = (raw: string, from: string) => {
    const trailing = raw.match(/[.,;:]+$/)?.[0] ?? "";
    const url = trailing ? raw.slice(0, -trailing.length) : raw;
    if (!url.startsWith("http")) return;
    if (url.includes("legalshaman.com")) return;
    if (/[{\$`]/.test(url)) return;
    const list = map.get(url) ?? [];
    if (!list.includes(from)) list.push(from);
    map.set(url, list);
  };

  const draftsDir = join(root, "data/carers-drafts");
  for (const name of readdirSync(draftsDir)) {
    if (!/\.md$/i.test(name) && name !== "index.json") continue;
    const text = readFileSync(join(draftsDir, name), "utf8");
    for (const m of text.match(URL_RE) ?? []) add(m, `carers-drafts/${name}`);
  }

  const embed = readFileSync(join(root, "data/signposting-carers.json"), "utf8");
  for (const m of embed.match(URL_RE) ?? []) add(m, "signposting-carers.json");

  return map;
}

async function probeOnce(
  url: string,
  method: "HEAD" | "GET",
  signal: AbortSignal,
): Promise<{ status: number | null; error: string | null }> {
  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal,
      headers: {
        "User-Agent": UA,
        Accept: method === "GET" ? "text/html,*/*" : "*/*",
      },
    });
    return { status: res.status, error: null };
  } catch (err) {
    return { status: null, error: err instanceof Error ? err.message : "fetch_failed" };
  }
}

async function probe(url: string): Promise<{ status: number | null; error: string | null }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    let result = await probeOnce(url, "HEAD", ac.signal);
    const shouldRetryGet =
      result.error != null ||
      result.status === 405 ||
      result.status === 403 ||
      result.status === 400;
    if (shouldRetryGet) {
      result = await probeOnce(url, "GET", ac.signal);
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function isSoftOk(status: number | null): boolean {
  if (status == null) return false;
  if (status >= 200 && status < 400) return true;
  // Bot / auth walls are soft failures for link presence tests.
  if (status === 401 || status === 403 || status === 406 || status === 429) return true;
  return false;
}

describe("carers draft and embed link check", () => {
  it("every outbound URL responds live or soft-blocked (not 404)", async () => {
    const urls = collectCarersUrls();
    assert.ok(urls.size >= 15, `expected carers URLs, got ${urls.size}`);

    const dead: Array<{ url: string; status: number | null; error: string | null; from: string[] }> =
      [];

    const entries = [...urls.entries()];
    for (let i = 0; i < entries.length; i += 6) {
      const batch = entries.slice(i, i + 6);
      const results = await Promise.all(
        batch.map(async ([url, from]) => {
          const result = await probe(url);
          return { url, from, ...result };
        }),
      );
      for (const row of results) {
        if (!isSoftOk(row.status)) dead.push(row);
      }
    }

    assert.deepEqual(
      dead,
      [],
      `dead carers links:\n${dead.map((d) => `${d.status ?? "err"} ${d.url} (${d.from.join(", ")}) ${d.error ?? ""}`).join("\n")}`,
    );
  });
});
