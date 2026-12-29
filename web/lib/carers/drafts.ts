import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

export type CarersDraftMeta = {
  file: string;
  slug: string;
  title: string;
  summary: string;
  matter: string;
  primaryQuery: string;
  order: number;
};

export type CarersDraftIndex = {
  date: string;
  status: string;
  note: string;
  publishHint: string;
  drafts: CarersDraftMeta[];
};

export type CarersDraftPage = CarersDraftMeta & {
  markdown: string;
  summaryBody: string;
  keyInformation: string[];
  practicalGuidance: string[];
  lawSection: { title: string; bullets: string[] } | null;
  checkedOn: string[];
  faq: Array<{ q: string; a: string }>;
  sources: Array<{ label: string; url: string }>;
  sections: Map<string, string>;
};

const DRAFTS_DIR = join(process.cwd(), "data", "carers-drafts");

function splitSections(markdown: string): Map<string, string> {
  const sections = new Map<string, string>();
  const parts = markdown.split(/^##\s+/m);
  const preamble = parts.shift() ?? "";
  sections.set("__preamble__", preamble);

  for (const part of parts) {
    const newline = part.indexOf("\n");
    if (newline === -1) {
      sections.set(part.trim(), "");
      continue;
    }
    const heading = part.slice(0, newline).trim();
    const body = part.slice(newline + 1).trim();
    sections.set(heading, body);
  }
  return sections;
}

function parseBulletLines(body: string): string[] {
  return body
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.replace(/^-\s+/, "").trim())
    .filter(Boolean);
}

function sectionBody(sections: Map<string, string>, name: string): string {
  for (const [heading, body] of sections) {
    if (heading.toLowerCase() === name.toLowerCase()) return body;
  }
  return "";
}

function parseFaq(body: string): Array<{ q: string; a: string }> {
  const items: Array<{ q: string; a: string }> = [];
  const blocks = body.split(/\n(?=\*\*)/).map((b) => b.trim()).filter(Boolean);
  for (const block of blocks) {
    const m = block.match(/^\*\*(.+?)\*\*\s*\n+([\s\S]+)$/);
    if (m) items.push({ q: m[1].trim(), a: m[2].trim() });
  }
  return items;
}

function parseSources(body: string): Array<{ label: string; url: string }> {
  const sources: Array<{ label: string; url: string }> = [];
  for (const line of body.split(/\n/)) {
    const m = line.match(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/);
    if (m) sources.push({ label: m[1], url: m[2] });
  }
  return sources;
}

function firstParagraph(body: string): string {
  return body
    .split(/\n\n/)
    .map((p) => p.trim())
    .find(Boolean)
    ?.replace(/\n/g, " ")
    .trim() ?? "";
}

let cachedIndex: CarersDraftIndex | null = null;

export function loadCarersDraftIndex(): CarersDraftIndex {
  if (cachedIndex) return cachedIndex;
  const path = join(DRAFTS_DIR, "index.json");
  const raw = JSON.parse(readFileSync(path, "utf8")) as CarersDraftIndex;
  cachedIndex = {
    ...raw,
    drafts: [...raw.drafts].sort((a, b) => a.order - b.order),
  };
  return cachedIndex;
}

export function listCarersDrafts(): CarersDraftMeta[] {
  return loadCarersDraftIndex().drafts;
}

export function getCarersDraftBySlug(slug: string): CarersDraftPage | null {
  const meta = listCarersDrafts().find((d) => d.slug === slug);
  if (!meta) return null;
  const filePath = join(DRAFTS_DIR, meta.file);
  if (!existsSync(filePath)) return null;
  const markdown = readFileSync(filePath, "utf8");
  const sections = splitSections(markdown);
  const summaryBody = firstParagraph(sectionBody(sections, "Summary"));
  const keyInformation = parseBulletLines(sectionBody(sections, "Key Information"));
  const practicalGuidance = parseBulletLines(sectionBody(sections, "Practical Guidance"));
  const lawRaw = sectionBody(sections, "What the law says in England and Wales");
  const lawSection = lawRaw
    ? { title: "What the law says in England and Wales", bullets: parseBulletLines(lawRaw) }
    : null;
  return {
    ...meta,
    markdown,
    summaryBody: summaryBody || meta.summary,
    keyInformation,
    practicalGuidance,
    lawSection,
    checkedOn: parseCheckedOn(sectionBody(sections, "Checked on")),
    faq: parseFaq(sectionBody(sections, "FAQ")),
    sources: parseSources(sectionBody(sections, "Sources")),
    sections,
  };
}

function parseCheckedOn(body: string): string[] {
  if (!body.trim()) return [];
  const out: string[] = [];
  for (const raw of body.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("- ")) {
      out.push(line.replace(/^-\s+/, "").trim());
      continue;
    }
    if (/^(Checked on|Rates are|Council charging|Scotland|Northern Ireland|Young carer|Succession|Fee remissions)\b/i.test(line)) {
      out.push(line);
    }
  }
  return out;
}

/** Dev helper: ensure every index entry has a file on disk. */
export function assertCarersDraftFilesPresent(): string[] {
  const missing: string[] = [];
  for (const draft of listCarersDrafts()) {
    if (!existsSync(join(DRAFTS_DIR, draft.file))) missing.push(draft.file);
  }
  if (existsSync(DRAFTS_DIR)) {
    for (const name of readdirSync(DRAFTS_DIR)) {
      // Numbered draft bodies only (ignore README.md and similar).
      if (!/^\d{2}-.+\.md$/i.test(name)) continue;
      if (!listCarersDrafts().some((d) => d.file === name)) {
        missing.push(`unindexed:${name}`);
      }
    }
  }
  return missing;
}
