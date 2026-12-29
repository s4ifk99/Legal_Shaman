/**
 * Relevance filter for advocate-turn sources.
 *
 * Wiki search scores on any shared word, so a long message with company or
 * person names can pull in unrelated pages. We keep a page only when it matches
 * the legal issue: decent score relative to the best hit, distinctive ISSUE
 * anchors in title/summary/category, and (when known) the matter area — not
 * keyword overlap on brands or place names.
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
  "general", "firm", "firms", "plus", "quote", "quoted", "resolve", "resolved", "resolution",
  "final", "original", "financial", "purchase", "purchased", "completed", "complete", "difference", "apology", "different",
  "thanks", "thank", "wells", "tunbri",
  // Common non-issue fillers (not a place-name or brand exclusion list).
  "august", "based", "signed", "taking", "other", "cited", "sent", "unable", "meanwh", "tempor",
  "starte", "type", "rated", "office", "approv", "requir", "grante", "accord", "procee", "necess",
  "forbid", "bringi", "planni", "bought", "recycled",
]);

/** Legal-issue vocabulary: these stems are preferred anchors for retrieval. */
const ISSUE_STEMS = new Set([
  "employ", "job", "offer", "contr", "dismiss", "redund", "tribun", "acas", "notice", "breach",
  "recrui", "grieva", "wages", "paysli", "workpl", "tenant", "landlo", "deposit", "evict",
  "possessi", "disrep", "homeles", "divorc", "custod", "probate", "execut", "benefi", "debt",
  "bailif", "refund", "faulty", "trader", "immigr", "asylum", "visa", "benefit", "sanction",
  "mediat", "solic", "ombuds", "policy", "confli", "intere", "sectio", "termin", "withdr",
  "compla", "overch", "disbur", "convey", "mould", "damp", "repair", "motori", "parkin",
  "pcn", "injur", "accide", "neglig", "ehcp", "exclus", "school", "nurse", "pilots",
  "neighb", "bounda", "noise", "asbest", "finance", "warranty",
]);

const MATTER_TITLE_RE: Record<string, RegExp> = {
  // Avoid bare "contract" / "offer": those match Wills and consumer pages.
  employment:
    /\b(employ(?:ment|er|ee)?s?|job\s+offer|offer\s+(?:letter|withdrawn)|tribunal|dismiss|redundan|acas|workplace|recruit|grievance|wages?|payslip|start\s+date|unfair\s+dismiss|nurse|pilot)\b/i,
  housing:
    /\b(tenant|landlord|housing|deposit|evict|possession|disrepair|rent|homeless|section\s*21|mould|damp|repairs?)\b/i,
  family: /\b(family|divorce|child|custody|contact|mediation|separation|prenup|cohabit)\b/i,
  divorce: /\b(family|divorce|child|custody|contact|mediation|separation)\b/i,
  debt: /\b(debt|bailiff|creditor|bankrupt|iva|arrears)\b/i,
  consumer:
    /\b(consumer|refund|trader|faulty|goods|ombudsman|chargeback|car\s+finance|warranty|motoring|parking|pcn)\b/i,
  "wills-probate": /\b(will|probate|executor|estate|inheritance|intestacy|caveat)\b/i,
  immigration: /\b(immigration|visa|asylum|refugee|home\s+office)\b/i,
  benefits: /\b(benefit|universal\s+credit|dwp|pip|sanction)\b/i,
  neighbour: /\b(neighbour|neighbor|boundary|fence|noise|nuisance|party\s+wall)\b/i,
  education: /\b(school|ehcp|exclusion|education|sen(?:d)?|ofsted)\b/i,
  crime: /\b(arrest|police|criminal|custody|charged|bail|offence)\b/i,
};

/** 6-char stem so "complaints" (compla) does not collide with "completed" (comple). */
function stem(term: string): string {
  return term.length > 6 ? term.slice(0, 6) : term;
}

export type AnchorOptions = {
  /** Prefer legal-issue stems when true (default). */
  preferIssueStems?: boolean;
};

function isIssueStem(s: string): boolean {
  if (ISSUE_STEMS.has(s)) return true;
  for (const iss of ISSUE_STEMS) {
    if (s.startsWith(iss) || iss.startsWith(s)) return true;
  }
  return false;
}

/** Distinctive lowercase stems from the user's message and noted facts. */
export function caseAnchorStems(
  parts: Array<string | undefined | null>,
  opts: AnchorOptions = {},
): string[] {
  const preferIssue = opts.preferIssueStems !== false;
  const issue: string[] = [];
  const other: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    for (const raw of part.toLowerCase().split(/[^a-z']+/)) {
      const t = raw.replace(/'s$/, "").trim();
      if (t.length < 4 || GENERIC_TERMS.has(t)) continue;
      const s = stem(t);
      if (seen.has(s)) continue;
      seen.add(s);
      if (isIssueStem(s)) issue.push(s);
      else other.push(s);
    }
  }
  if (!preferIssue) return [...issue, ...other];
  // Prefer issue stems; when the issue set is thin, keep supporting stems so
  // specialist pages (solicitor complaints, deposit schemes) still match.
  if (issue.length >= 3) return [...issue, ...other.slice(0, 2)];
  if (issue.length === 0) return other.slice(0, 10);
  return [...issue, ...other.slice(0, Math.max(0, 6 - issue.length))];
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

export type FilterRelevanceOptions = {
  /** Coarse matter / area (employment, housing, …). Used to drop cross-domain pages. */
  matterType?: string | null;
};

function normalizeMatterKey(matterType: string): string {
  return matterType.toLowerCase().replace(/[\s_/]+/g, "-");
}

/**
 * When matter is known, keep pages that match that matter's issue vocabulary.
 * Cross-domain pages (another matter's pattern, conflicting category) are dropped.
 * This is issue gating, not a brand or place-name exclusion list.
 */
export function matterAllowsHit(hit: RelevanceHit, matterType?: string | null): boolean {
  if (!matterType) return true;
  const key = normalizeMatterKey(matterType);
  if (key === "general" || key === "other") return true;
  const hay = `${hit.title} ${hit.summary || ""} ${hit.category || ""}`;
  const own = MATTER_TITLE_RE[key];

  if (own) {
    if (own.test(hay)) return true;
    return false;
  }

  // Unknown matter key: reject when category clearly belongs to another domain.
  const cat = (hit.category || "").toLowerCase();
  if (!cat) return true;
  const foreignCats: Array<{ cat: string; matters: string[] }> = [
    { cat: "wills", matters: ["wills", "probate"] },
    { cat: "housing", matters: ["housing", "tenancy"] },
    { cat: "immigration", matters: ["immigration"] },
    { cat: "consumer", matters: ["consumer"] },
    { cat: "family", matters: ["family", "divorce"] },
    { cat: "employment", matters: ["employment"] },
    { cat: "crime", matters: ["crime", "criminal"] },
  ];
  for (const row of foreignCats) {
    if (!cat.includes(row.cat)) continue;
    if (row.matters.some((m) => key.includes(m))) return true;
    return false;
  }
  return true;
}

/** Keep only hits that are clearly about this case. Returns [] rather than off-topic pages. */
export function filterRelevantHits<T extends RelevanceHit>(
  hits: T[],
  contextParts: Array<string | undefined | null>,
  opts: FilterRelevanceOptions = {},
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
      matterAllowsHit(h, opts.matterType),
  );
}

/** Build a wiki search query biased to the legal issue, not company names. */
export function issueFocusedSearchQuery(
  userMessage: string,
  matterType: string | null | undefined,
  extra: Array<string | undefined | null> = [],
): string {
  const stems = caseAnchorStems([userMessage, matterType, ...extra]);
  const matterStem = matterType ? stem(matterType.replace(/[\s_/]+/g, "")) : "";
  const issueBits = stems.filter(
    (s) =>
      ISSUE_STEMS.has(s) ||
      isIssueStem(s) ||
      (matterStem && (s.startsWith(matterStem.slice(0, 4)) || matterStem.startsWith(s.slice(0, 4)))),
  );
  const head = [matterType, ...issueBits.slice(0, 8)].filter(Boolean).join(" ");
  // Keep a short slice of the user message for specificity, but put issue terms first.
  const slice = userMessage.replace(/\s+/g, " ").trim().slice(0, 120);
  return `${head} ${slice}`.replace(/\s+/g, " ").trim().slice(0, 300);
}
