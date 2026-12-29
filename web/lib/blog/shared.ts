/** Client-safe blog helpers (no server-only imports). */

/** Bulk index buckets that swamp situation guides in section lists. */
const META_CATEGORIES = new Set(["directory", "reference"]);

export function isMetaCategory(category: string): boolean {
  return META_CATEGORIES.has(category.trim().toLowerCase());
}

export function stripMarkdownNoise(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\[\[|\]\]/g, "").trim();
}

export function formatCategoryLabel(category: string): string {
  return category.replace(/_/g, " ");
}

export const INDEX_LETTERS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
  "#",
] as const;

export type IndexLetter = (typeof INDEX_LETTERS)[number];

export type KeywordPostRef = {
  id: string;
  title: string;
  category: string;
  href: string;
};

export type KeywordEntry = {
  key: string;
  label: string;
  letter: IndexLetter;
  count: number;
  posts: KeywordPostRef[];
};

/** Cap posts listed under one keyword on the page (full count still shown). */
export const KEYWORD_POSTS_PREVIEW = 8;

/** Cap keywords rendered for one letter (or a cross-letter search). */
export const KEYWORDS_PAGE_CAP = 200;

export function letterForKey(key: string): IndexLetter {
  const ch = key.trim().charAt(0).toUpperCase();
  if (ch >= "A" && ch <= "Z") return ch as IndexLetter;
  return "#";
}

export function parseIndexLetter(raw: string | undefined | null): IndexLetter | null {
  if (!raw) return null;
  const v = raw.trim().toUpperCase();
  if (v === "#" || v === "0-9" || v === "NUM") return "#";
  if (v.length === 1 && v >= "A" && v <= "Z") return v as IndexLetter;
  return null;
}

export function displayLabel(raw: string): string {
  const cleaned = stripMarkdownNoise(raw).replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((part) => {
      if (/^[A-Z0-9]{2,}$/.test(part)) return part;
      if (/^\d/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ");
}

export function filterKeywords(entries: KeywordEntry[], q: string): KeywordEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter(
    (entry) =>
      entry.key.includes(needle) ||
      entry.label.toLowerCase().includes(needle),
  );
}
