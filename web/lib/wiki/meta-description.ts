/** Unique, short wiki meta descriptions for search results. */

export const WIKI_META_DESCRIPTION_MAX = 160;

function cleanWikiMetaText(value: string): string {
  return value.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

function firstSentence(text: string): string {
  const match = text.match(/^(.+?[.!?])(?:\s|$)/);
  return match?.[1] ?? text;
}

/** Trim to about 150 to 160 characters on a word boundary. */
export function clipWikiMetaDescription(
  text: string,
  max = WIKI_META_DESCRIPTION_MAX,
): string {
  const clean = cleanWikiMetaText(text);
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  const minKeep = Math.floor(max * 0.7);
  const clipped = (lastSpace >= minKeep ? sliced.slice(0, lastSpace) : sliced).trim();
  return clipped.replace(/[,;:]+$/, "");
}

export type WikiMetaSource = {
  metaDescription?: string | null;
  summary?: string | null;
};

/**
 * Prefer an explicit short description. Otherwise use the first sentence of
 * the summary, trimmed so the meta tag is not the full article.
 */
export function wikiMetaDescription(page: WikiMetaSource | null | undefined): string | undefined {
  if (!page) return undefined;
  const explicit = page.metaDescription ? cleanWikiMetaText(page.metaDescription) : "";
  if (explicit) {
    return explicit.length <= WIKI_META_DESCRIPTION_MAX ? explicit : clipWikiMetaDescription(explicit);
  }
  const summary = page.summary ? cleanWikiMetaText(page.summary) : "";
  if (!summary) return undefined;
  return clipWikiMetaDescription(firstSentence(summary));
}
