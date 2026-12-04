/**
 * Check outbound resource URLs used on the site.
 *
 * Collects http(s) links from signposting, free-services, GUIDE_SERVICES,
 * trusted sources, v1 directories, and the rewrite-table destinations, then
 * requests each URL with a browser user-agent.
 *
 * Usage:
 *   cd web
 *   npx tsx scripts/check-resource-links.ts
 *   npx tsx scripts/check-resource-links.ts --out /tmp/link-check-report.json
 *
 * Exit 0 if every URL is live (2xx/3xx) or allowed as a soft failure
 * (401/403/429 — often bot-blocked). Exit 2 if any URL is dead
 * (404/410, DNS, timeout, TLS, connection refused).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { RESOURCE_URL_REWRITES } from "../lib/resources/url-rewrites";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const TIMEOUT_MS = 20_000;
const CONCURRENCY = 8;

const SOURCES = [
  "data/signposting-resources.json",
  "data/coherence/v1Directories.json",
  "data/coherence/freeServicesIndex.json",
  "lib/cases/free-services.ts",
  "lib/cases/pro-bono-guide-knowledge.ts",
  "lib/legal-search/external-fallback/trusted-sources.ts",
  "lib/data.ts",
];

const URL_RE = /https?:\/\/[^\s)\]"'<>]+/g;

type Check = {
  url: string;
  status: number | null;
  finalUrl: string | null;
  error: string | null;
  class: "live" | "blocked" | "dead";
  from: string[];
};

function collect(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (raw: string, from: string) => {
    const trailing = raw.match(/[.,;:]+$/)?.[0] ?? "";
    const url = trailing ? raw.slice(0, -trailing.length) : raw;
    if (!url.startsWith("http")) return;
    if (url.includes("legalshaman.com")) return;
    // Skip TypeScript/JSON search templates, not real URLs.
    if (/[{\$`]/.test(url)) return;
    const list = map.get(url) ?? [];
    if (!list.includes(from)) list.push(from);
    map.set(url, list);
  };
  const root = resolve(process.cwd());
  for (const rel of SOURCES) {
    const text = readFileSync(resolve(root, rel), "utf8");
    for (const m of text.match(URL_RE) ?? []) add(m, rel);
  }
  for (const { to } of RESOURCE_URL_REWRITES) add(to, "lib/resources/url-rewrites.ts");
  return map;
}

function classify(status: number | null, error: string | null): Check["class"] {
  if (error) return "dead";
  if (status == null) return "dead";
  if (status >= 200 && status < 400) return "live";
  if (status === 401 || status === 403 || status === 406 || status === 429) return "blocked";
  return "dead";
}

async function probe(url: string): Promise<{ status: number | null; finalUrl: string | null; error: string | null }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: ac.signal,
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
    });
    return { status: res.status, finalUrl: res.url, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: null, finalUrl: null, error: message };
  } finally {
    clearTimeout(timer);
  }
}

async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, () => worker()));
  return out;
}

async function main() {
  const outFlag = process.argv.indexOf("--out");
  const outPath = outFlag >= 0 ? process.argv[outFlag + 1] : null;
  const collected = collect();
  const urls = [...collected.keys()].sort();
  const results = await pool(urls, CONCURRENCY, async (url) => {
    const probed = await probe(url);
    const row: Check = {
      url,
      status: probed.status,
      finalUrl: probed.finalUrl,
      error: probed.error,
      class: classify(probed.status, probed.error),
      from: collected.get(url) ?? [],
    };
    const mark = row.class === "live" ? "OK" : row.class === "blocked" ? "BLOCKED" : "DEAD";
    console.log(`${mark}\t${row.status ?? "ERR"}\t${url}${row.error ? `\t${row.error}` : ""}`);
    return row;
  });

  const dead = results.filter((r) => r.class === "dead");
  const blocked = results.filter((r) => r.class === "blocked");
  const live = results.filter((r) => r.class === "live");
  const report = {
    checked: results.length,
    live: live.length,
    blocked: blocked.length,
    dead: dead.length,
    deadUrls: dead,
    blockedUrls: blocked,
  };
  console.log(
    `\nChecked ${report.checked}: ${report.live} live, ${report.blocked} bot-blocked, ${report.dead} dead.`,
  );
  if (dead.length) {
    console.log("Dead URLs:");
    for (const row of dead) {
      console.log(`  - ${row.url} (${row.error ?? row.status}) [${row.from.join(", ")}]`);
    }
  }
  if (outPath) writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  process.exitCode = dead.length ? 2 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
