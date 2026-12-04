/**
 * Apply RESOURCE_URL_REWRITES across source data (JSON, TS, MD, TXT).
 * Drops JSON resource objects whose URL host is in REMOVED_RESOURCE_HOSTS.
 *
 * Skips wiki-index.json (runtime rewrite covers live wiki bodies; the file is
 * a 100MB LFS blob and other PRs may touch it) and the rewrite table itself.
 *
 * Usage: npx tsx scripts/apply-resource-url-rewrites.ts [--dry-run]
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import {
  isRemovedResourceUrl,
  rewriteResourceUrl,
  rewriteResourceUrlsInText,
} from "../lib/resources/url-rewrites";

const dryRun = process.argv.includes("--dry-run");
const ROOT = resolve(process.cwd());
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".cache",
  ".next",
  "dist",
  "build",
  "coverage",
]);
const SKIP_FILES = new Set([
  "wiki-index.json",
  "url-rewrites.ts",
  "url-rewrites.test.ts",
  "apply-resource-url-rewrites.ts",
  "check-resource-links.ts",
  "rewrite-resource-urls-in-db.ts",
]);
const EXTS = new Set([".json", ".ts", ".tsx", ".js", ".mjs", ".md", ".txt"]);

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (EXTS.has(extname(name)) && !SKIP_FILES.has(name)) out.push(p);
  }
  return out;
}

/** Rewrite http(s) URLs in a string, leaving removed hosts in place (JSON-safe). */
function rewriteUrlsKeepRemoved(text: string): string {
  return text.replace(/https?:\/\/[^\s)\]"'<>]+/gi, (match) => {
    const trailing = match.match(/[.,;:]+$/)?.[0] ?? "";
    const core = trailing ? match.slice(0, -trailing.length) : match;
    if (isRemovedResourceUrl(core)) return match;
    return rewriteResourceUrl(core) + trailing;
  });
}

function rewriteJson(value: unknown): { value: unknown; rewrites: number; removed: number } {
  let rewrites = 0;
  let removed = 0;
  const walkValue = (v: unknown): unknown => {
    if (Array.isArray(v)) {
      const next: unknown[] = [];
      for (const item of v) {
        if (
          item &&
          typeof item === "object" &&
          "url" in item &&
          typeof (item as { url?: unknown }).url === "string" &&
          isRemovedResourceUrl((item as { url: string }).url)
        ) {
          removed++;
          continue;
        }
        next.push(walkValue(item));
      }
      return next;
    }
    if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) {
      if (isRemovedResourceUrl(v)) return v;
      const next = rewriteResourceUrl(v);
      if (next !== v) rewrites++;
      return next;
    }
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
        out[k] = walkValue(child);
      }
      return out;
    }
    return v;
  };
  return { value: walkValue(value), rewrites, removed };
}

const files = walk(ROOT);
const changes: Array<{ file: string; rewrites: number; removed: number }> = [];

for (const file of files) {
  const original = readFileSync(file, "utf8");
  const ext = extname(file);
  let next = original;
  let rewrites = 0;
  let removed = 0;

  if (ext === ".json") {
    next = rewriteUrlsKeepRemoved(original);
    try {
      const parsed = JSON.parse(original);
      const result = rewriteJson(parsed);
      rewrites = result.rewrites;
      removed = result.removed;
      if (removed) {
        const indent = original.includes("\n  ") ? 2 : 2;
        next = JSON.stringify(result.value, null, indent);
        if (original.endsWith("\n")) next += "\n";
      }
    } catch {
      // keep the text-level rewrite
    }
  } else if (ext === ".md" || ext === ".txt") {
    next = rewriteResourceUrlsInText(original);
  } else {
    next = rewriteUrlsKeepRemoved(original);
  }

  if (next === original) continue;
  if (!rewrites && !removed) {
    const before = (original.match(/https?:\/\/[^\s"']+/g) ?? []).length;
    const after = (next.match(/https?:\/\/[^\s"']+/g) ?? []).length;
    rewrites = Math.max(1, Math.abs(before - after) || 1);
  }
  changes.push({ file: relative(ROOT, file), rewrites, removed });
  if (!dryRun) writeFileSync(file, next, "utf8");
}

console.log(
  JSON.stringify(
    { event: "apply_resource_url_rewrites", dryRun, filesChanged: changes.length, changes },
    null,
    2,
  ),
);
