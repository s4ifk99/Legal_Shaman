import { wikiPagePublicPath } from "@/lib/wiki/public-url";
import type { WikiPageIndex } from "@/lib/wiki/types";
import {
  INDEX_LETTERS,
  displayLabel,
  isMetaCategory,
  letterForKey,
  stripMarkdownNoise,
  type IndexLetter,
  type KeywordEntry,
  type KeywordPostRef,
} from "@/lib/blog/shared";

export {
  INDEX_LETTERS,
  KEYWORD_POSTS_PREVIEW,
  displayLabel,
  filterKeywords,
  letterForKey,
  parseIndexLetter,
  type IndexLetter,
  type KeywordEntry,
  type KeywordPostRef,
} from "@/lib/blog/shared";

export type KeywordIndexSnapshot = {
  letters: IndexLetter[];
  letterCounts: Record<IndexLetter, number>;
  entriesByLetter: Record<IndexLetter, KeywordEntry[]>;
  builtAt: string;
  pageCount: number;
  keywordCount: number;
};

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "then",
  "so",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "into",
  "of",
  "on",
  "to",
  "up",
  "with",
  "without",
  "about",
  "after",
  "before",
  "over",
  "under",
  "i",
  "me",
  "my",
  "we",
  "our",
  "you",
  "your",
  "he",
  "she",
  "it",
  "its",
  "they",
  "them",
  "their",
  "this",
  "that",
  "these",
  "those",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "not",
  "no",
  "nor",
  "too",
  "very",
  "just",
  "also",
  "than",
  "there",
  "here",
  "when",
  "where",
  "why",
  "how",
  "what",
  "which",
  "who",
  "can",
  "could",
  "should",
  "would",
  "may",
  "might",
  "must",
  "will",
  "out",
  "off",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "such",
  "only",
  "own",
  "same",
  "vs",
  "via",
  "per",
  "etc",
  "uk",
  "gb",
  "ew",
  "helps",
  "help",
  "guide",
  "guides",
  "england",
  "wales",
  "scotland",
  "northern",
  "ireland",
  "using",
  "use",
  "get",
  "got",
  "make",
  "made",
  "take",
  "took",
  "new",
  "old",
  "one",
  "two",
  "first",
  "second",
  "again",
  "still",
  "already",
  "like",
  "need",
  "needs",
  "wanted",
  "want",
  "able",
  "area",
  "areas",
  "page",
  "pages",
  "section",
  "part",
]);

const TITLE_JUNK = new Set([
  "who",
  "helps",
  "can",
  "i",
  "my",
  "a",
  "an",
  "the",
  "in",
  "england",
  "and",
  "wales",
  "uk",
]);

function emptyLetterMap<T>(factory: () => T): Record<IndexLetter, T> {
  const out = {} as Record<IndexLetter, T>;
  for (const letter of INDEX_LETTERS) out[letter] = factory();
  return out;
}

function normalizeKey(raw: string): string {
  return stripMarkdownNoise(raw)
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9&'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isUsefulToken(token: string): boolean {
  if (!token) return false;
  if (STOPWORDS.has(token) || TITLE_JUNK.has(token)) return false;
  if (token.length < 3 && !/^\d+$/.test(token)) return false;
  if (/^[\d'-]+$/.test(token) && token.length < 2) return false;
  if (/^\d{4}$/.test(token)) return false;
  return true;
}

function tokenize(text: string): string[] {
  return normalizeKey(text)
    .split(" ")
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter(Boolean);
}

/**
 * Pull keyword candidates from a page using existing fields only.
 * Tokens from title, category label, related concepts; plus significant bigrams.
 */
export function extractKeywordsFromPage(page: WikiPageIndex): string[] {
  const found = new Set<string>();

  const addPhrase = (raw: string) => {
    const key = normalizeKey(raw);
    if (!key || key.length < 3) return;
    const tokens = key.split(" ");
    if (tokens.length === 1) {
      if (isUsefulToken(tokens[0]!)) found.add(tokens[0]!);
      return;
    }
    if (tokens.some((t) => isUsefulToken(t))) found.add(key);
  };

  addPhrase(page.category);
  for (const concept of page.relatedConcepts ?? []) {
    addPhrase(concept.replace(/^\[\[|\]\]$/g, ""));
  }

  const titleTokens = tokenize(page.title).filter((t) => isUsefulToken(t));
  for (const token of titleTokens) found.add(token);
  for (let i = 0; i < titleTokens.length - 1; i += 1) {
    const a = titleTokens[i]!;
    const b = titleTokens[i + 1]!;
    if (a.length >= 3 && b.length >= 3) found.add(`${a} ${b}`);
  }

  return [...found];
}

function isSituationPage(page: WikiPageIndex): boolean {
  if (page.relativePath.endsWith("_index.md")) return false;
  if (isMetaCategory(page.category)) return false;
  return true;
}

type BuildBucket = {
  label: string;
  posts: Map<string, KeywordPostRef>;
};

let cached: KeywordIndexSnapshot | null = null;

export function buildKeywordIndex(pages: WikiPageIndex[]): KeywordIndexSnapshot {
  const buckets = new Map<string, BuildBucket>();

  let pageCount = 0;
  for (const page of pages) {
    if (!isSituationPage(page)) continue;
    pageCount += 1;
    const ref: KeywordPostRef = {
      id: page.id,
      title: page.title,
      category: page.category,
      href: wikiPagePublicPath(page.id),
    };
    for (const key of extractKeywordsFromPage(page)) {
      const existing = buckets.get(key);
      if (existing) {
        existing.posts.set(page.id, ref);
      } else {
        buckets.set(key, {
          label: displayLabel(key),
          posts: new Map([[page.id, ref]]),
        });
      }
    }
  }

  const entriesByLetter = emptyLetterMap<KeywordEntry[]>(() => []);
  for (const [key, bucket] of buckets) {
    const count = bucket.posts.size;
    if (count < 1) continue;
    const letter = letterForKey(key);
    const posts = [...bucket.posts.values()].sort((a, b) =>
      a.title.localeCompare(b.title, "en-GB"),
    );
    entriesByLetter[letter].push({
      key,
      label: bucket.label,
      letter,
      count,
      posts,
    });
  }

  const letterCounts = emptyLetterMap(() => 0);
  let keywordCount = 0;
  for (const letter of INDEX_LETTERS) {
    entriesByLetter[letter].sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, "en-GB");
    });
    letterCounts[letter] = entriesByLetter[letter].length;
    keywordCount += entriesByLetter[letter].length;
  }

  return {
    letters: [...INDEX_LETTERS],
    letterCounts,
    entriesByLetter,
    builtAt: new Date().toISOString(),
    pageCount,
    keywordCount,
  };
}

export function getKeywordIndex(): KeywordIndexSnapshot {
  if (!cached) {
    // Lazy-load so unit tests of pure extractors avoid server-only modules.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getWikiIndex } = require("@/lib/wiki/load-index") as typeof import("@/lib/wiki/load-index");
    cached = buildKeywordIndex(getWikiIndex().pages);
  }
  return cached;
}

export function firstLetterWithEntries(snapshot: KeywordIndexSnapshot): IndexLetter {
  for (const letter of INDEX_LETTERS) {
    if (snapshot.letterCounts[letter] > 0) return letter;
  }
  return "A";
}
