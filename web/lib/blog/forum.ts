import { getWikiPublishMap } from "@/lib/wiki/published";
import { SITEMAP_PRIORITY_WIKI_IDS } from "@/lib/wiki/sitemap-priority";
import type { WikiPageIndex } from "@/lib/wiki/types";

export type BlogSort = "new" | "top";

export type BlogFeedItem = {
  id: string;
  title: string;
  category: string;
  summary: string;
  publishedAt: string | null;
  readingMinutes: number;
  /** Real, content derived score used in the left rail (reading minutes). */
  score: number;
  href: string;
};

/** Bulk index buckets that swamp situation guides in section lists. */
const META_CATEGORIES = new Set(["directory", "reference"]);

export function isMetaCategory(category: string): boolean {
  return META_CATEGORIES.has(category.trim().toLowerCase());
}

export function stripMarkdownNoise(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\[\[|\]\]/g, "").trim();
}

export function estimateReadingMinutes(page: {
  summary?: string;
  keyInformation?: string[];
  practicalGuidance?: string[];
  content?: string;
}): number {
  const parts = [
    page.summary ?? "",
    ...(page.keyInformation ?? []),
    ...(page.practicalGuidance ?? []),
    page.content ?? "",
  ];
  const words = parts
    .join(" ")
    .replace(/[#>*`\[\]()]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function formatCategoryLabel(category: string): string {
  return category.replace(/_/g, " ");
}

export function formatPostedDate(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
}

export function toFeedItem(
  page: WikiPageIndex & { publishedAt?: string | null },
  href: string,
): BlogFeedItem {
  const readingMinutes = estimateReadingMinutes(page);
  return {
    id: page.id,
    title: page.title,
    category: page.category,
    summary: stripMarkdownNoise(page.summary || ""),
    publishedAt: page.publishedAt ?? null,
    readingMinutes,
    score: readingMinutes,
    href,
  };
}

function isIndexPage(page: WikiPageIndex): boolean {
  return page.relativePath.endsWith("_index.md");
}

function qualityScore(page: WikiPageIndex): number {
  return (
    Math.min(page.summary.length, 400) +
    page.keyInformation.length * 40 +
    page.practicalGuidance.length * 30
  );
}

/**
 * Build the default blog feed from existing wiki index data only.
 * sort=new prefers publish dates; sort=top prefers sitemap priority then quality.
 * Directory / Reference pages are excluded unless that category is explicitly selected.
 */
export function buildBlogFeed(opts: {
  pages: WikiPageIndex[];
  sort: BlogSort;
  category?: string;
  limit?: number;
}): BlogFeedItem[] {
  const limit = opts.limit ?? 40;
  const category = (opts.category || "").trim().toLowerCase();
  const dates = getWikiPublishMap();
  const priority = new Map(SITEMAP_PRIORITY_WIKI_IDS.map((id, i) => [id, i]));

  let rows = opts.pages.filter((p) => !isIndexPage(p));
  if (category) {
    rows = rows.filter((p) => p.category.toLowerCase() === category);
  } else {
    rows = rows.filter((p) => !isMetaCategory(p.category));
  }

  rows = [...rows].sort((a, b) => {
    if (opts.sort === "top") {
      const ap = priority.has(a.id) ? priority.get(a.id)! : 10_000;
      const bp = priority.has(b.id) ? priority.get(b.id)! : 10_000;
      if (ap !== bp) return ap - bp;
      return qualityScore(b) - qualityScore(a);
    }

    const at = dates[a.id]?.publishedAt ? Date.parse(dates[a.id]!.publishedAt) : 0;
    const bt = dates[b.id]?.publishedAt ? Date.parse(dates[b.id]!.publishedAt) : 0;
    if (bt !== at) return bt - at;
    return qualityScore(b) - qualityScore(a);
  });

  return rows.slice(0, limit).map((page) =>
    toFeedItem(
      {
        ...page,
        publishedAt: dates[page.id]?.publishedAt ?? dates[page.id]?.updatedAt ?? null,
      },
      "",
    ),
  );
}

/** Section list for the sidebar: real topic categories only (no Directory/Reference). */
export function listBlogSections(
  categories: Array<{ category: string; count: number }>,
  limit = 24,
): Array<{ category: string; count: number }> {
  return categories.filter((row) => !isMetaCategory(row.category)).slice(0, limit);
}

export function attachHrefs(
  items: BlogFeedItem[],
  hrefForId: (id: string) => string,
): BlogFeedItem[] {
  return items.map((item) => ({ ...item, href: hrefForId(item.id) }));
}
