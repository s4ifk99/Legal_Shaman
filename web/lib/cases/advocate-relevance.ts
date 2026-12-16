/**
 * Relevance filter for advocate-turn sources.
 *
 * Wiki search scores on any shared word, so a long, generic message ("refund", "charge",
 * "bill") can pull in unrelated pages (parking, energy supplier, holiday refunds). We only
 * keep a page when it clearly matches the case: a decent score relative to the best hit AND at
 * least two distinctive case terms appearing in its title/summary/category.
 *
 * Matter-aware: shared place words ("front door") must not pull a parcel-theft page into a
 * landlord repair matter. Prefer topic anchors from understanding.
 */

import { normaliseUserStory, understandMatter } from "@/lib/cases/understand-matter";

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
  "general", "firm", "firms", "plus", "quote", "quoted", "resolve", "resolved", "resolution",
  "final", "original", "financial", "purchase", "purchased", "completed", "complete", "difference", "apology", "different",
  // Weak place / object words: alone they match the wrong wiki pages (parcel at front door).
  "front", "door", "doors", "outside", "left", "parcel", "package", "stolen", "missing",
  "fix", "thing", "issue", "problem", "fixing",
]);

/** Topic stems we boost when the matter is known. */
const MATTER_TOPIC_STEMS: Record<string, string[]> = {
  housing: ["landlo", "tenant", "tenanc", "disrep", "repair", "evict", "deposit", "mould", "damp", "homeless", "shelter", "housing"],
  employment: ["employ", "dismiss", "redund", "wages", "tribun", "acas", "grieva", "workpl"],
  debt: ["debt", "bailif", "credit", "arrear", "ccj", "bankru"],
  consumer: ["refund", "faulty", "trader", "seller", "warrant", "chargeb"],
  benefits: ["benefi", "univers", "sanction", "dwp", "pip", "esa"],
  family: ["divorc", "child", "custody", "contact", "mediat"],
  "wills-probate": ["probate", "execut", "will", "estate", "inherit", "benefi"],
};

/** 6-char stem so "complaints" (compla) does not collide with "completed" (comple). */
function stem(term: string): string {
  return term.length > 6 ? term.slice(0, 6) : term;
}

/** Distinctive lowercase stems from the user's message and noted facts. */
export function caseAnchorStems(parts: Array<string | undefined | null>): string[] {
  const out = new Set<string>();
  const joined = parts.filter(Boolean).join("\n");
  const normalised = normaliseUserStory(joined);
  for (const raw of normalised.toLowerCase().split(/[^a-z']+/)) {
    const t = raw.replace(/'s$/, "").trim();
    if (t.length < 4 || GENERIC_TERMS.has(t)) continue;
    out.add(stem(t));
  }
  // Boost matter-topic stems so a repair case prefers housing pages over parcel pages.
  try {
    const understood = understandMatter(joined);
    const areaKey = understood.caseArea !== "other" ? understood.caseArea : understood.disputeKind;
    const boost = MATTER_TOPIC_STEMS[areaKey] || MATTER_TOPIC_STEMS[understood.disputeKind] || [];
    for (const b of boost) {
      // Only add topic boosts that also appear (fuzzy) in the story, or always for strong area.
      if (understood.caseArea === "housing" || understood.disputeKind === "housing") {
        if (["landlo", "tenant", "disrep", "repair", "housing"].includes(b)) out.add(b);
      }
    }
    if (understood.signals.repairIssue) {
      out.add("repair");
      out.add("disrep");
      out.add("landlo");
    }
  } catch {
    /* understanding optional for pure unit tests with empty parts */
  }
  return [...out];
}

/** How many distinct case anchors appear in the hit's title + summary + category. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
}

/** True when at least one case anchor starts a word in the page TITLE. */
export function titleHasAnchor(hit: RelevanceHit, anchors: string[]): boolean {
  const words = wordsOf(hit.title);
  return anchors.some((a) => words.some((w) => w.startsWith(a)));
}

export function anchorOverlap(hit: RelevanceHit, anchors: string[]): number {
  // Match on WORD STARTS only, so "firm" does not match "confirm" and "compl" does not match "complete".
  const words = `${hit.title} ${hit.summary || ""} ${hit.category || ""}`
    .toLowerCase()
    .split(/[^a-z']+/)
    .filter(Boolean);
  let n = 0;
  for (const a of anchors) if (words.some((w) => w.startsWith(a))) n += 1;
  return n;
}

export const MIN_ANCHOR_OVERLAP = 2;
export const MIN_SCORE_RATIO = 0.5;
export const MIN_ABS_SCORE = 20;

/** Cross-matter titles that shared object words must not pull in. */
function rejectsForMatter(hit: RelevanceHit, contextParts: Array<string | undefined | null>): boolean {
  const joined = contextParts.filter(Boolean).join("\n");
  const understood = understandMatter(joined);
  const title = hit.title.toLowerCase();
  const blob = `${hit.title} ${hit.summary || ""} ${hit.category || ""}`.toLowerCase();

  if (understood.caseArea === "housing" || understood.disputeKind === "housing") {
    if (/\b(parcel|package|courier|delivery|stolen|not delivered|left outside)\b/.test(title)) return true;
    if (understood.signals.repairIssue && /\b(parking|pcn|holiday|flight|energy supplier|direct debit)\b/.test(title)) {
      return true;
    }
    // Social-housing complaint pages need a known social landlord.
    if (
      understood.signals.landlordType === "unknown" &&
      /\b(social housing|housing association|council tenant)\b/.test(title) &&
      /\bcomplain/.test(title)
    ) {
      return true;
    }
    // Require a housing cue somewhere on the page when the story is housing.
    if (!/\b(landlord|tenant|tenancy|housing|disrepair|repair|deposit|evict|homeless|shelter|rent)\b/.test(blob)) {
      return true;
    }
  }
  if (understood.disputeKind === "employment" || understood.caseArea === "employment") {
    if (/\b(landlord|tenancy|parking|pcn|parcel)\b/.test(title)) return true;
    // Use the user message only: matter labels like "dismissal or redundancy" must not
    // keep redundancy-pay pages for an ordinary sacking story.
    const userStory = String(contextParts[0] || "").toLowerCase();
    const storyHasRedundancy = /\bredundan\w*\b/.test(userStory);
    // Redundancy-pay pages are off-topic for ordinary dismissal / sackings.
    if (/\bredundancy pay\b/.test(title) && !storyHasRedundancy) return true;
    if (
      /\bredundancy\b/.test(title) &&
      !/\b(dismiss|sack|fired|unfair)\b/.test(title) &&
      !storyHasRedundancy
    ) {
      return true;
    }
  }
  if (understood.disputeKind === "consumer" && understood.signals.repairIssue === false) {
    if (/\b(landlord|tenancy|eviction)\b/.test(title) && !/\b(refund|trader|faulty|consumer)\b/.test(blob)) {
      return true;
    }
  }
  return false;
}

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
      anchorOverlap(h, anchors) >= MIN_ANCHOR_OVERLAP &&
      titleHasAnchor(h, anchors) &&
      !rejectsForMatter(h, contextParts),
  );
}
