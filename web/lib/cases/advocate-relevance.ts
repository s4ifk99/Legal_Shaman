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
  employment: ["employ", "dismiss", "unfair", "redund", "wages", "tribun", "acas", "grieva", "workpl"],
  debt: ["debt", "bailif", "credit", "arrear", "ccj", "bankru"],
  consumer: ["refund", "faulty", "trader", "seller", "warrant", "chargeb", "parkin", "clamp", "pcn"],
  benefits: ["benefi", "univers", "sanction", "dwp", "pip", "esa", "points", "award"],
  family: ["child", "custod", "contac", "arrang", "mediat", "parent"],
  divorce: ["child", "custod", "contac", "arrang", "mediat", "parent"],
  immigration: ["visa", "refus", "appeal", "asylum", "homeof", "remova", "deport"],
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
  // Boost specific-problem stems so retrieval prefers the right wiki pages.
  try {
    const understood = understandMatter(joined);
    const story = understood.normalisedStory.toLowerCase();
    const areaKey = understood.caseArea !== "other" ? understood.caseArea : understood.disputeKind;
    const boost = MATTER_TOPIC_STEMS[areaKey] || MATTER_TOPIC_STEMS[understood.disputeKind] || [];
    // Only add an area boost when that stem already appears in the story (or a strong signal).
    for (const b of boost) {
      if ([...out].some((a) => a === b || a.startsWith(b) || b.startsWith(a))) out.add(b);
    }
    if (understood.signals.repairIssue) {
      out.add("repair");
      out.add("disrep");
      out.add("landlo");
    }
    if (/\b(dismiss|sacked|fired)\b/.test(story)) {
      out.add("dismiss");
      out.add("unfair");
    }
    if (/\b(kids?|children|child|contact|custody)\b/.test(story)) {
      out.add("child");
      out.add("contac");
      out.add("arrang");
    }
    if (/\bpip\b|personal independence/.test(story)) {
      out.add("pip");
      out.add("points");
    }
    if (/\b(parking|pcn|clamp)\b/.test(story)) {
      out.add("parkin");
      out.add("clamp");
    }
    if (/\b(visa|asylum|home office)\b/.test(story)) {
      out.add("visa");
      out.add("refus");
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
  // User message only — matter labels must not invent story facts (e.g. "redundancy").
  const userStory = String(contextParts[0] || "").toLowerCase();

  if (understood.caseArea === "housing" || understood.disputeKind === "housing") {
    if (/\b(parcel|package|courier|delivery|stolen|not delivered|left outside)\b/.test(title)) return true;
    if (understood.signals.repairIssue && /\b(parking|pcn|holiday|flight|energy supplier|direct debit)\b/.test(title)) {
      return true;
    }
    // Social-housing / right-to-repair-for-social-tenants pages need a known social landlord.
    if (
      understood.signals.landlordType === "unknown" &&
      (/\b(social housing|housing association|council tenant)\b/.test(title) ||
        /\bright to repair\b/.test(title)) &&
      (/\bcomplain/.test(title) || /\bsocial housing\b/.test(title) || /\bright to repair\b/.test(title))
    ) {
      return true;
    }
    if (!/\b(landlord|tenant|tenancy|housing|disrepair|repair|deposit|evict|homeless|shelter|rent)\b/.test(blob)) {
      return true;
    }
  }
  if (understood.disputeKind === "debt" || understood.caseArea === "debt") {
    // Do not keep pages that assume the debt is not owed unless the user said that.
    if (/\bif you don'?t owe|do not owe the debt|don'?t owe the debt\b/.test(title) && !/\b(don'?t owe|do not owe|not my debt|wrong person)\b/.test(userStory)) {
      return true;
    }
  }
  if (understood.disputeKind === "employment" || understood.caseArea === "employment") {
    if (/\b(landlord|tenancy|parking|pcn|parcel)\b/.test(title)) return true;
    const storyHasRedundancy = /\bredundan\w*\b/.test(userStory);
    const dismissalPrimary =
      /\b(dismiss\w*|sacked|sack(?:ed|ing)?|fired)\b/.test(userStory) && !storyHasRedundancy;
    if (/\bredundancy pay\b/.test(title) && !storyHasRedundancy) return true;
    if (
      /\bredundancy\b/.test(title) &&
      !/\b(dismiss|sack|fired|unfair)\b/.test(title) &&
      !storyHasRedundancy
    ) {
      return true;
    }
    // Dismissal is the primary problem: drop unpaid-overtime / holiday-pay / jury-service / notice angles.
    if (dismissalPrimary) {
      if (/\bunpaid overtime|claim back unpaid overtime\b/.test(title) && !/\bdismiss|sack|unfair\b/.test(title)) {
        return true;
      }
      if (/\bjury service\b/.test(title)) return true;
      if (/\bholiday pay\b/.test(title) && !/\bdismiss|sack|unfair\b/.test(title)) return true;
      if (/\bnotice period|notice pay\b/.test(title) && !/\bdismiss|sack|unfair\b/.test(title)) return true;
      // Employer-facing liability guides are not the worker's dismissal page.
      if (/\bfor employers\b/.test(title)) return true;
      // Keep only pages that speak to dismissal / unfair dismissal.
      if (!/\b(dismiss|unfair|sack|tribunal|constructive)\b/.test(title)) return true;
    }
  }
  if (understood.caseArea === "family" || understood.disputeKind === "divorce") {
    const contactStory = /\b(kids?|children|child|contact|custody|weekend)\b/.test(userStory);
    if (contactStory) {
      // Title must be about children/contact/arrangements — divorce/separation titles are off-topic
      // even when the page body mentions children in passing.
      if (
        /\b(divorce|separation|financ)\b/.test(title) &&
        !/\b(child|children|contact|custody|parenting|arrangements)\b/.test(title)
      ) {
        return true;
      }
      if (!/\b(child|children|contact|custody|parenting|arrangements|mediat)\b/.test(title)) {
        return true;
      }
    }
  }
  if (understood.caseArea === "immigration") {
    if (!/\b(visa|asylum|immigration|home office|leave to remain|removal|deport|refugee|settlement)\b/.test(blob)) {
      return true;
    }
    // Soft listicle / "revealed" blog pages are a weak fit for a live refusal.
    if (/\b\d+\s+common reasons\b/.test(title) || /\brevealed\b/.test(title)) return true;
    // Spousal / entry routes when the story is a renewal refusal + removal fear.
    if (
      /\b(spousal|spouse visa|fiancé|fiance|visit(?:or)? visa|student visa)\b/.test(title) &&
      !/\b(spouse|husband|wife|fiancé|fiance|visit|student)\b/.test(userStory)
    ) {
      return true;
    }
    // Refusal / removal stories need refusal, appeal, or removal pages — not status or delay guides.
    const refusalStory =
      /\b(refus|refused|rejection)\b/.test(userStory) ||
      understood.subtype === "visa refusal";
    if (refusalStory) {
      const aboutRefusalOrRemoval = /\b(refus|appeal|removal|deport|challenge|reconsider|administrative review)\b/.test(
        title,
      );
      const aboutStatusOrDelay =
        /\b(evisa|online immigration status|application is delayed|visa application is delayed|biometric|share code)\b/.test(
          title,
        );
      if (aboutStatusOrDelay && !aboutRefusalOrRemoval) return true;
      if (
        !aboutRefusalOrRemoval &&
        /\b(status|delay|evisa|visa application)\b/.test(title) &&
        !/\b(refus|appeal|removal)\b/.test(blob)
      ) {
        return true;
      }
    }
  }
  if (understood.caseArea === "benefits") {
    if (/^other types of benefits$/i.test(title.trim())) return true;
    // Housing-related benefits pages are off-topic for UC sanction / PIP decisions.
    if (
      /\bhousing related benefits|housing benefit|council tax reduction\b/.test(title) &&
      !/\b(housing benefit|council tax)\b/.test(userStory)
    ) {
      return true;
    }
    if (/\bpip\b|personal independence/.test(userStory) && !/\bpip|personal independence|points|descriptor\b/.test(title)) {
      return true;
    }
    if (
      /\bsanction\b/.test(userStory) &&
      /\b(universal credit|\buc\b)\b/.test(userStory) &&
      !/\bsanction\b/.test(title)
    ) {
      return true;
    }
    // Story already has a sanction: drop prevention / "how to avoid" pages.
    if (
      /\bsanction\b/.test(userStory) &&
      /\b(how to avoid|avoid a|prevent(?:ing)?|claimant commitments)\b/.test(title) &&
      !/\b(what to do if|if you get|challenge|mandatory reconsideration|appeal|got a)\b/.test(title)
    ) {
      return true;
    }
  }
  if (understood.caseArea === "consumer" || understood.disputeKind === "consumer") {
    if (/\b(parking|pcn|clamp)\b/.test(userStory)) {
      if (!/\b(parking|pcn|clamp|tow|motoring|bailiff)\b/.test(title)) return true;
      // Drop pages framed around a different parking scenario than the story.
      const storyNeverVisited = /\b(never visited|place i never|wrong (?:car park|location))\b/.test(userStory);
      const storyNeverOwned = /\b(never owned|not my (?:car|vehicle)|wrong (?:car|vehicle|keeper))\b/.test(userStory);
      const storyMissedDeadline = /\b(missed|passed).{0,24}deadline|deadline.{0,24}missed\b/.test(userStory);
      if (/\b(never visited|place i never)\b/.test(title) && !storyNeverVisited) return true;
      if (/\b(never owned|car i never)\b/.test(title) && !storyNeverOwned) return true;
      if (/\b(appeal deadline missed|missed (?:the )?deadline)\b/.test(title) && !storyMissedDeadline) {
        return true;
      }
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
