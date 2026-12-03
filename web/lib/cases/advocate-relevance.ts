/**
 * Relevance filter for advocate-turn sources.
 *
 * Wiki search scores on any shared word, so a long, generic message ("refund", "charge",
 * "bill") can pull in unrelated pages (parking, energy supplier, holiday refunds). We only
 * keep a page when it clearly matches the case: a decent score relative to the best hit AND at
 * least two distinctive case terms appearing in its title/summary/category.
 */

export type RelevanceHit = {
  title: string;
  summary?: string;
  category?: string;
  score: number;
};

const GENERIC_TERMS = new Set([
  "about", "after", "again", "also", "amount", "anything", "asked", "back", "because", "been",
  "being", "bill", "billed", "charge", "charged", "claim", "complain", "could", "didn't", "does",
  "doing", "done", "from", "gave", "give", "going", "have", "help", "here", "into", "just",
  "know", "legal", "letter", "made", "make", "money", "month", "months", "need", "never",
  "advice", "options", "over", "paid", "pay", "payment", "please", "refund", "refunds",
  "right", "rights", "said", "should", "some", "still", "tell", "than", "that", "their",
  "them", "then", "there", "they", "thing", "this", "time", "told", "want", "weeks", "week",
  "were", "what", "when", "which", "while", "will", "with", "without", "would", "year", "years",
  "your", "mine", "work", "worked", "agreed", "extra", "first", "last", "three", "twice",
  "email", "emailed", "reply", "respond", "response", "house", "home",
]);

function stem(term: string): string {
  return term.length > 5 ? term.slice(0, 5) : term;
}

/** Distinctive lowercase stems from the user's message and noted facts. */
export function caseAnchorStems(parts: Array<string | undefined | null>): string[] {
  const out = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    for (const raw of part.toLowerCase().split(/[^a-z']+/)) {
      const t = raw.replace(/'s$/, "").trim();
      if (t.length < 4 || GENERIC_TERMS.has(t)) continue;
      out.add(stem(t));
    }
  }
  return [...out];
}

/** How many distinct case anchors appear in the hit's title + summary + category. */
export function anchorOverlap(hit: RelevanceHit, anchors: string[]): number {
  const hay = `${hit.title} ${hit.summary || ""} ${hit.category || ""}`.toLowerCase();
  let n = 0;
  for (const a of anchors) if (hay.includes(a)) n += 1;
  return n;
}

export const MIN_ANCHOR_OVERLAP = 2;
export const MIN_SCORE_RATIO = 0.5;
export const MIN_ABS_SCORE = 20;

/** Keep only hits that are clearly about this case. Returns [] rather than off-topic pages. */
export function filterRelevantHits<T extends RelevanceHit>(
  hits: T[],
  contextParts: Array<string | undefined | null>,
): T[] {
  if (!hits.length) return [];
  const anchors = caseAnchorStems(contextParts);
  if (!anchors.length) return [];
  const top = Math.max(...hits.map((h) => h.score));
  return hits.filter(
    (h) =>
      h.score >= MIN_ABS_SCORE &&
      h.score >= top * MIN_SCORE_RATIO &&
      anchorOverlap(h, anchors) >= MIN_ANCHOR_OVERLAP,
  );
}
