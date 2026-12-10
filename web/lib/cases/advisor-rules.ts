/**
 * Pure, deterministic advisor rules shared by /api/cases/turn, advocate-flow, UI, and tests:
 * - Small-talk & display gating
 * - 12-area case classification & subtype inference
 * - Deterministic helpRouting (emergency, mediator, solicitor, legal aid, free-advice pairing)
 * - Checklist grounding & deduplication against stepsAlreadyTaken
 * - Vague-answer detection & escalation into a neutral third-person CaseSummary
 * - Stable checklist item hashing
 */

import type {
  CaseArea,
  CaseFacts,
  CaseSummary,
  HelpRouting,
  SuggestedHelpDoor,
} from "@/lib/cases/advocate-types";
import type { Nation } from "@/lib/cases/nation";
import { NATION_NAMES } from "@/lib/cases/nation";

const SMALL_TALK_RE =
  /^\s*(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|how\s+are\s+you|hello\s+how\s+are\s+you|hi\s+how\s+are\s+you|hey\s+how\s+are\s+you|hi\s+there|hey\s+there|thanks?(?:\s+you)?(?:\s+(?:very\s+much|so\s+much|a\s+lot))?|thank\s+you(?:\s+(?:very\s+much|so\s+much))?|ok(?:ay)?|cool|great|cheers|bye|goodbye|test(?:ing)?)(?:\s+(?:today|now|mate|friend|there|please|bot|shaman|legal\s+shaman|everyone|guys|doing))?[!?. ,]*$/i;

const WILL_NOUN_RE =
  /\b(?:(?:the|a|an|my|his|her|their|our|last|father(?:'s)?|mother(?:'s)?|dad(?:'s)?|mum(?:'s)?|parent(?:'s)?|grandmother(?:'s)?|grandfather(?:'s)?|valid|invalid|new|old|contested|disputed|signed|unsigned|copy\s+of\s+(?:the\s+|a\s+)?|contest(?:ing)?\s+(?:a\s+|the\s+)?|challeng(?:e|ing)\s+(?:a\s+|the\s+)?|left\s+out\s+of\s+(?:a\s+|the\s+)?)\s+will|wills?\s+(?:and|&)\s+probate)\b/i;

const LEGAL_SIGNAL_RE =
  /\b(probate|estate|executor|beneficiary|inherit(?:ance|ed)?|landlord|tenant|evict|section\s*21|section\s*8|deposit|rent|disrepair|homeless|dismiss|fired|redundan|employer|tribunal|acas|wages?|harass|discriminat|divorce|child\s+arrangements?|custody|contact|maintenance|domestic\s+abuse|refund|faulty|trader|bailiff|debt|arrears|court|claim|solicitor|lawyer|mediator|mediation|legal\s+aid|free\s+advice|visa|asylum|immigration|arrest|police|criminal|charged|universal\s+credit|dwp|sanction|pip|benefit|school|ehcp|exclusion|injury|accident|negligence|neighbour|boundary|noise|caveat|intestacy)\b/i;

export function isSmallTalk(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (LEGAL_SIGNAL_RE.test(cleaned) || WILL_NOUN_RE.test(cleaned)) return false;
  return SMALL_TALK_RE.test(cleaned);
}

export function isExplicitPersonRequest(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(need\s+a\s+(?:solicitor|lawyer|mediator)|speak\s+(?:to|with)\s+(?:a\s+)?(?:solicitor|lawyer|mediator|someone|adviser|advisor)|find\s+(?:me\s+)?(?:a\s+)?(?:solicitor|lawyer|mediator)|free\s+legal\s+advice|recommend\s+(?:a\s+)?(?:solicitor|lawyer|mediator)|can\s+i\s+talk\s+to\s+someone)\b/.test(
    t,
  );
}

export function classifyCaseArea(story: string, modelArea?: CaseArea | null): CaseArea {
  if (modelArea && modelArea !== "other") return modelArea;
  const t = story.toLowerCase();

  if (
    WILL_NOUN_RE.test(t) ||
    /\b(probate|executor|beneficiary|intestacy|inheritance|estate\s+dispute|caveat|letters?\s+of\s+administration)\b/.test(
      t,
    )
  ) {
    return "wills-probate";
  }
  if (
    /\b(section\s*21|section\s*8|evict|possession\s+notice|landlord|tenant|tenancy|deposit|disrepair|homeless|housing\s+association|rent\s+arrears)\b/.test(
      t,
    )
  ) {
    return "housing";
  }
  if (
    /\b(child\s+arrangements?|divorce|separation|custody|contact\s+with\s+(?:my|our)\s+child|family\s+court|domestic\s+abuse|non[- ]?molestation|consent\s+order|ex[- ]?(?:husband|wife|partner|spouse))\b/.test(
      t,
    )
  ) {
    return "family";
  }
  if (
    /\b(employer|dismiss|fired|redundan|workplace|wages?|payslip|tribunal|acas|grievance|unfair\s+dismissal|zero\s+hours)\b/.test(
      t,
    )
  ) {
    return "employment";
  }
  if (/\b(visa|asylum|immigration|home\s+office|deport|indefinite\s+leave|brp)\b/.test(t)) {
    return "immigration";
  }
  if (/\b(arrest|police\s+interview|charged\s+with|magistrates|crown\s+court|criminal|offence|bail\s+conditions)\b/.test(t)) {
    return "crime";
  }
  if (/\b(universal\s+credit|\buc\b|dwp|mandatory\s+reconsideration|pip|esa|benefit\s+(?:appeal|sanction|overpayment))\b/.test(t)) {
    return "benefits";
  }
  if (/\b(ehcp|school\s+exclusion|sendist|special\s+educational\s+needs|university\s+appeal)\b/.test(t)) {
    return "education";
  }
  if (/\b(personal\s+injury|whiplash|medical\s+negligence|clinical\s+negligence|accident\s+at\s+work|road\s+traffic\s+accident)\b/.test(t)) {
    return "personal-injury";
  }
  if (/\b(bailiff|debt\s+collector|ccj|council\s+tax\s+arrears|credit\s+card\s+debt|breathing\s+space|iva|bankruptcy)\b/.test(t)) {
    return "debt";
  }
  if (/\b(refund|faulty|bought|seller|trader|builder|delivery|chargeback|section\s*75|warranty|consumer)\b/.test(t)) {
    return "consumer";
  }
  return "other";
}

export function inferSubtype(area: CaseArea, story: string): string | undefined {
  const t = story.toLowerCase();
  if (area === "wills-probate") {
    if (/\b(executor|not\s+communicat|refus\w*\s+to\s+share|won'?t\s+show)\b/.test(t)) {
      return "executor not communicating";
    }
    if (/\b(contest|challeng|capacity|undue\s+influence|left\s+out|inheritance\s+act)\b/.test(t)) {
      return "contested will";
    }
    if (/\b(intestacy|no\s+will|without\s+a\s+will)\b/.test(t)) return "intestacy";
    if (/\b(account|estate\s+account|assets)\b/.test(t)) return "estate account";
    return "estate dispute";
  }
  if (area === "housing") {
    if (/\b(section\s*21|section\s*8|evict|possession)\b/.test(t)) return "eviction or possession notice";
    if (/\bdeposit\b/.test(t)) return "tenancy deposit";
    if (/\b(disrepair|damp|mould|repairs?)\b/.test(t)) return "disrepair";
    return "housing dispute";
  }
  if (area === "family") {
    if (/\b(child|children|contact|custody)\b/.test(t)) return "child arrangements";
    if (/\b(divorce|dissolution|finances?|consent\s+order)\b/.test(t)) return "separation and finances";
    if (/\b(domestic\s+abuse|non[- ]?molestation|safety)\b/.test(t)) return "domestic abuse protection";
    return "family dispute";
  }
  if (area === "employment") {
    if (/\b(dismiss|fired|redundan)\b/.test(t)) return "dismissal or redundancy";
    if (/\b(wages?|pay|holiday\s+pay)\b/.test(t)) return "unpaid wages";
    return "workplace dispute";
  }
  return undefined;
}

const EMERGENCY_RE =
  /\b(in\s+danger\s+now|immediate\s+danger|threaten(?:ing|ed)\s+to\s+kill|domestic\s+abuse|domestic\s+violence|hit\s+me|assaulted\s+me|homeless\s+tonight|locked\s+out\s+tonight|sleeping\s+rough\s+tonight|nowhere\s+to\s+sleep\s+tonight)\b/i;

const URGENT_DEADLINE_RE =
  /\b(tomorrow|tonight|this\s+week|in\s+(?:[1-9]|1\d|2[0-7])\s+days?|within\s+(?:[1-9]|1\d|2[0-7])\s+days?|court\s+hearing\s+(?:this|next)\s+week|bailiffs?\s+coming|eviction\s+date|possession\s+hearing)\b/i;

const COURT_OR_SOLICITOR_RE =
  /\b(court\s+(?:claim|proceedings|order|hearing|letter|papers|summons)|threaten(?:ing|ed)\s+(?:court|legal\s+action)|letter\s+before\s+(?:action|claim)|section\s*21|section\s*8|possession\s+notice|evict(?:ion|ed|ing)|contested\s+(?:will|probate)|challeng(?:e|ing)\s+(?:a|the)\s+will|inheritance\s+act|caveat|criminal|arrest|immigration|asylum|serious\s+injury|clinical\s+negligence)\b/i;

const RELATIVE_RE =
  /\b(sibling|brother|sister|stepbrother|stepsister|mother|father|mum|dad|parent|aunt|uncle|cousin|relative|family\s+member|estranged)\b/i;

const NEIGHBOUR_RE = /\b(neighbour|neighbor|boundary|fence|noise|shared\s+drive)\b/i;

const URGENCY_RANK: Record<HelpRouting["urgency"], number> = {
  standard: 0,
  urgent: 1,
  emergency: 2,
};

function maxUrgency(a: HelpRouting["urgency"], b: HelpRouting["urgency"]): HelpRouting["urgency"] {
  return URGENCY_RANK[a] >= URGENCY_RANK[b] ? a : b;
}

export function enforceHelpRouting(input: {
  story: string;
  latestMessage: string;
  area: CaseArea;
  modelRouting?: Partial<HelpRouting> | null;
  facts?: CaseFacts | null;
  priorRouting?: HelpRouting | null;
  priorArea?: CaseArea | null;
}): HelpRouting {
  const combined = `${input.story}\n${input.latestMessage}`;
  const t = combined.toLowerCase();
  const sameTopic =
    !input.priorArea ||
    input.priorArea === "other" ||
    input.area === "other" ||
    input.priorArea === input.area;
  const stickyPrior = sameTopic ? input.priorRouting || null : null;

  const reasons = new Set<string>(
    [
      ...(stickyPrior?.reasons || []),
      ...(input.modelRouting?.reasons || []),
    ]
      .map((r) => r.trim())
      .filter(Boolean),
  );

  // Small talk with no real area and no sticky prior routing -> all false
  if (
    !stickyPrior &&
    input.area === "other" &&
    isSmallTalk(input.latestMessage) &&
    isSmallTalk(input.story)
  ) {
    return {
      needsFreeAdvice: false,
      needsMediator: false,
      needsSolicitor: false,
      urgency: "standard",
      reasons: [],
    };
  }

  let urgency: HelpRouting["urgency"] = maxUrgency(
    stickyPrior?.urgency || "standard",
    input.modelRouting?.urgency || "standard",
  );
  let needsFreeAdvice = Boolean(stickyPrior?.needsFreeAdvice || input.modelRouting?.needsFreeAdvice);
  let needsMediator = Boolean(stickyPrior?.needsMediator || input.modelRouting?.needsMediator);
  let needsSolicitor = Boolean(stickyPrior?.needsSolicitor || input.modelRouting?.needsSolicitor);
  let legalAidOnly = Boolean(stickyPrior?.legalAidOnly || input.modelRouting?.legalAidOnly);
  let miamApplies = Boolean(stickyPrior?.miamApplies || input.modelRouting?.miamApplies);

  // 1. Emergency
  if (EMERGENCY_RE.test(combined)) {
    urgency = "emergency";
    needsFreeAdvice = true;
    needsSolicitor = true;
    reasons.add("Urgent safety or homelessness risk reported");
  }

  // 2. Urgent deadline (< 28 days)
  const deadlinesText = (input.facts?.deadlines || []).join(" ");
  if (urgency !== "emergency" && (URGENT_DEADLINE_RE.test(combined) || URGENT_DEADLINE_RE.test(deadlinesText))) {
    urgency = "urgent";
    needsSolicitor = true;
    reasons.add("There is a short deadline or upcoming hearing");
  }

  // 3. Explicit ask for a person
  if (isExplicitPersonRequest(input.latestMessage) || isExplicitPersonRequest(input.story)) {
    needsFreeAdvice = true;
    if (/\b(solicitor|lawyer|someone)\b/i.test(input.latestMessage)) {
      needsSolicitor = true;
      reasons.add("You asked to speak with a solicitor");
    }
    if (/\bmediator|mediation\b/i.test(input.latestMessage)) {
      needsMediator = true;
      reasons.add("You asked about mediation");
    }
  }

  // 4. Mediator routing rules
  if (input.area === "family") {
    needsFreeAdvice = true;
    if (!/\b(domestic\s+abuse|domestic\s+violence|safety|assault)\b/i.test(t)) {
      needsMediator = true;
      miamApplies = true;
      reasons.add("Family disputes usually require considering mediation (MIAM) before court");
    }
  }
  if (NEIGHBOUR_RE.test(t)) {
    needsFreeAdvice = true;
    needsMediator = true;
    reasons.add("Neighbour disputes often resolve faster through mediation");
  }
  if (input.area === "wills-probate" && RELATIVE_RE.test(t)) {
    needsFreeAdvice = true;
    needsMediator = true;
    needsSolicitor = true;
    reasons.add("There is a dispute with a family member over an estate");
  }
  if (input.area === "employment" && !/\b(tribunal\s+claim\s+issued|et1\s+submitted)\b/i.test(t)) {
    needsFreeAdvice = true;
    needsMediator = true;
    reasons.add("Workplace disputes usually go through ACAS conciliation before tribunal");
  }

  // 5. Solicitor routing rules
  if (
    COURT_OR_SOLICITOR_RE.test(combined) ||
    input.area === "wills-probate" ||
    input.area === "crime" ||
    input.area === "immigration" ||
    input.area === "personal-injury"
  ) {
    needsSolicitor = true;
    if (input.area === "housing" && /\b(section\s*21|section\s*8|evict|possession|homeless)\b/i.test(t)) {
      reasons.add("Eviction or possession notices carry strict legal rules and deadlines");
    } else if (input.area === "wills-probate") {
      reasons.add("Estate and probate disputes often need specialist advice on rights and time limits");
    } else if (reasons.size === 0) {
      reasons.add("This matter involves formal legal rights or potential court proceedings");
    }
  }

  // 6. Legal aid scope
  if (
    (input.area === "housing" && /\b(section\s*21|section\s*8|evict|possession|homeless|serious\s+disrepair)\b/i.test(t)) ||
    (input.area === "family" && /\b(domestic\s+abuse|domestic\s+violence|non[- ]?molestation|child\s+protection|social\s+services)\b/i.test(t)) ||
    input.area === "immigration" ||
    input.area === "crime" ||
    (input.area === "education" && /\b(ehcp|sen|special\s+educational|discrimination)\b/i.test(t))
  ) {
    legalAidOnly = true;
    reasons.add("Legal aid may cover this category subject to means and merits");
  }

  // 7. Always pair solicitor with free advice; any real area gets free advice
  if (needsSolicitor || needsMediator || input.area !== "other") {
    needsFreeAdvice = true;
  }

  return {
    needsFreeAdvice,
    needsMediator,
    needsSolicitor,
    ...(legalAidOnly ? { legalAidOnly: true } : {}),
    ...(miamApplies ? { miamApplies: true } : {}),
    urgency,
    reasons: Array.from(reasons).slice(0, 3),
  };
}

export function shouldShowPlan(input: {
  area: CaseArea;
  helpRouting: HelpRouting;
  checklist: string[];
  latestMessage: string;
  story: string;
}): boolean {
  if (input.area === "other" && isSmallTalk(input.latestMessage) && isSmallTalk(input.story)) {
    return false;
  }
  if (input.area !== "other") return true;
  const anyHelp =
    input.helpRouting.needsFreeAdvice ||
    input.helpRouting.needsMediator ||
    input.helpRouting.needsSolicitor;
  return anyHelp && input.checklist.length > 0;
}

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "your", "from", "have", "about",
  "into", "what", "when", "where", "which", "will", "would", "could", "should",
  "they", "them", "their", "there", "been", "being", "some", "more", "than",
  "then", "only", "also", "very", "just", "over", "under", "check", "contact",
  "ask", "get", "keep", "make", "send", "find", "write", "speak",
]);

function meaningfulTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}

function overlaps(a: string, b: string, threshold = 0.5): boolean {
  const ta = meaningfulTokens(a);
  const tb = new Set(meaningfulTokens(b));
  if (ta.length === 0 || tb.size === 0) return false;
  let hits = 0;
  for (const tok of ta) {
    if (tb.has(tok)) hits += 1;
  }
  return hits / ta.length >= threshold;
}

/**
 * Post-process checklist items:
 * 1. Drop any item that duplicates stepsAlreadyTaken.
 * 2. When groundingCorpus is non-empty, drop items with zero meaningful overlap
 *    with the retrieved guidance, free services, or baseline process steps.
 */
export function groundChecklist(input: {
  items: string[];
  stepsAlreadyTaken?: string[];
  groundingCorpus?: string[];
}): string[] {
  const taken = (input.stepsAlreadyTaken || []).map((s) => s.trim()).filter(Boolean);
  const corpus = (input.groundingCorpus || []).join(" ").toLowerCase();
  const corpusTokens = new Set(meaningfulTokens(corpus));
  const checkGrounding = corpusTokens.size > 0;

  const out: string[] = [];
  const seen = new Set<string>();

  for (const raw of input.items) {
    const item = raw.replace(/^[-•*\d.)\s]+/, "").trim();
    if (!item || item.length < 6) continue;
    const norm = item.toLowerCase();
    if (seen.has(norm)) continue;

    // 1. Skip items already done
    if (taken.some((done) => norm.includes(done.toLowerCase()) || overlaps(item, done, 0.55))) {
      continue;
    }

    // 2. Grounding check: require >=2 overlapping meaningful tokens (or >=50% overlap on very short 1-2 token items)
    if (checkGrounding) {
      const toks = Array.from(new Set(meaningfulTokens(item)));
      if (toks.length > 0) {
        const hits = toks.filter((tok) => corpusTokens.has(tok) || corpus.includes(tok)).length;
        const required = toks.length >= 3 ? 2 : Math.max(1, Math.ceil(toks.length * 0.5));
        if (hits < required) continue;
      }
    }

    seen.add(norm);
    out.push(item);
    if (out.length >= 4) break;
  }

  return out;
}

const VAGUE_ANSWER_RE =
  /^\s*(?:not\s+sure|i\s*(?:'m|am)\s+not\s+sure|i\s+don'?t\s+know|don'?t\s+know|no\s+idea|none\s+of\s+these|neither|unsure|maybe|not\s+really|hard\s+to\s+say|can'?t\s+remember|i\s+can'?t\s+tell|unclear|whatever|anything)[!?. ,]*$/i;

export function isVagueAnswer(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (VAGUE_ANSWER_RE.test(cleaned)) return true;
  // Very short non-specific reply with no legal or factual signal
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 3 && !LEGAL_SIGNAL_RE.test(cleaned) && !/\d/.test(cleaned)) {
    return /\b(dunno|unsure|maybe|idk|confused|lost|stuck|help)\b/i.test(cleaned);
  }
  return false;
}

export function shouldEscalateVague(priorVagueTurns: number, currentIsVague: boolean): boolean {
  return currentIsVague && priorVagueTurns >= 1;
}

export function suggestedHelpFromRouting(routing: HelpRouting): SuggestedHelpDoor[] {
  const doors: SuggestedHelpDoor[] = [];
  if (routing.needsFreeAdvice) doors.push("free-advice");
  if (routing.legalAidOnly) doors.push("legal-aid");
  if (routing.needsMediator) doors.push("mediator");
  if (routing.needsSolicitor) doors.push("solicitor");
  return doors;
}

function normaliseKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function docMatches(a: string, b: string): boolean {
  const na = normaliseKey(a);
  const nb = normaliseKey(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = meaningfulTokens(na);
  const tb = new Set(meaningfulTokens(nb));
  if (ta.length === 0 || tb.size === 0) return false;
  const hits = ta.filter((t) => tb.has(t)).length;
  return hits >= Math.min(2, ta.length, tb.size);
}

function mergeUniqueStrings(lists: Array<string[] | undefined>, max = 10): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const val = String(raw || "").trim();
      if (!val) continue;
      const key = normaliseKey(val);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(val);
      if (out.length >= max) return out;
    }
  }
  return out;
}

function extractDocsUserConfirmedHaving(story: string): string[] {
  const found: string[] = [];
  const re =
    /\b(?:i\s+(?:have|got|'ve\s+got|do\s+have|already\s+have)|we\s+have)\s+(?:a\s+|the\s+|his\s+|her\s+|my\s+|copies?\s+of\s+(?:the\s+)?)?([a-z][a-z\s]{3,40}?)(?=[.,;!?]|\s+(?:and|but|though|although|not|however)\b|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(story)) !== null) {
    const candidate = match[1]?.trim();
    if (
      candidate &&
      /\b(certificate|will|letter|notice|contract|tenancy|agreement|statement|receipt|invoice|email|photo|report|record|medical|bank|mortgage|deed|order|payslip|p45|p60)\b/i.test(
        candidate,
      )
    ) {
      found.push(candidate.charAt(0).toUpperCase() + candidate.slice(1));
    }
  }
  return found;
}

export function buildNeutralCaseSummary(input: {
  modelSummary?: CaseSummary | null;
  facts: CaseFacts;
  area: CaseArea;
  nation: Nation | null;
  story: string;
  routing: HelpRouting;
  priorSummary?: CaseSummary | null;
}): CaseSummary {
  const prior = input.priorSummary || null;
  const model = input.modelSummary || null;
  const sameTopic =
    !prior ||
    prior.category.area === "other" ||
    input.area === "other" ||
    prior.category.area === input.area;
  const basePrior = sameTopic ? prior : null;

  const nationLabel = input.nation
    ? NATION_NAMES[input.nation]
    : model?.category?.nation && model.category.nation !== "Unknown"
      ? model.category.nation
      : basePrior?.category?.nation || "Unknown";
  const subtype =
    model?.category?.subtype ||
    basePrior?.category?.subtype ||
    inferSubtype(input.area, input.story);

  const storyLines = input.story
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16 && !isSmallTalk(s) && !isVagueAnswer(s));

  const factCandidates = mergeUniqueStrings(
    [
      basePrior?.keyFacts,
      model?.keyFacts,
      input.facts.location ? [`Location: ${input.facts.location}`] : [],
      (input.facts.amounts || []).map((a) => `Amount mentioned: ${a}`),
      (input.facts.dates || []).map((d) => `Date mentioned: ${d}`),
      input.facts.tenancyType ? [`Tenancy type: ${input.facts.tenancyType}`] : [],
      input.facts.employmentType ? [`Employment status: ${input.facts.employmentType}`] : [],
      input.facts.stage ? [`Current stage: ${input.facts.stage}`] : [],
      (input.facts.documentsHeld || []).map((d) => `Document held: ${d}`),
    ],
    8,
  );

  if (factCandidates.length < 3) {
    for (const line of storyLines) {
      if (factCandidates.length >= 4) break;
      const clipped = line.length > 140 ? `${line.slice(0, 137)}…` : line;
      if (!factCandidates.some((f) => normaliseKey(f) === normaliseKey(clipped))) {
        factCandidates.push(clipped);
      }
    }
  }

  // Merge parties incrementally so prior roles (e.g. "User") and relationships (e.g. "estranged") are preserved
  const partyMap = new Map<string, { role: string; relationship?: string }>();
  const allParties = [
    ...(basePrior?.parties || []),
    ...(model?.parties || []),
    ...(input.facts.parties || []).map((p) => ({ role: p })),
  ];
  for (const p of allParties) {
    const role = (p.role || "").trim();
    if (!role) continue;
    const key = normaliseKey(role);
    const existing = partyMap.get(key);
    if (!existing) {
      partyMap.set(key, {
        role,
        ...(p.relationship?.trim() ? { relationship: p.relationship.trim() } : {}),
      });
    } else if (
      p.relationship?.trim() &&
      (!existing.relationship || p.relationship.length > existing.relationship.length)
    ) {
      partyMap.set(key, {
        role: existing.role,
        relationship: p.relationship.trim(),
      });
    }
  }
  const parties = Array.from(partyMap.values()).slice(0, 6);

  // Merge timeline events incrementally
  const timelineSeen = new Set<string>();
  const timeline: Array<{ date?: string; event: string }> = [];
  for (const ev of [...(basePrior?.timeline || []), ...(model?.timeline || [])]) {
    const event = (ev.event || "").trim();
    if (!event) continue;
    const key = normaliseKey(event);
    if (timelineSeen.has(key)) continue;
    timelineSeen.add(key);
    timeline.push({ ...(ev.date?.trim() ? { date: ev.date.trim() } : {}), event });
  }

  // Documents: move items to `have` whenever confirmed, and remove them from `missing`
  const storyConfirmedHave = extractDocsUserConfirmedHaving(input.story);
  const haveDocs = mergeUniqueStrings(
    [
      basePrior?.documents?.have,
      model?.documents?.have,
      input.facts.documentsHeld,
      storyConfirmedHave,
    ],
    10,
  );
  const rawMissing = mergeUniqueStrings(
    [basePrior?.documents?.missing, model?.documents?.missing],
    10,
  );
  const missingDocs = rawMissing.filter(
    (mDoc) => !haveDocs.some((hDoc) => docMatches(mDoc, hDoc)),
  );

  const unknowns = mergeUniqueStrings(
    [basePrior?.unknowns, model?.unknowns, input.facts.missing],
    8,
  ).filter((u) => !haveDocs.some((hDoc) => docMatches(u, hDoc)));

  const deadlines = mergeUniqueStrings(
    [basePrior?.deadlines, model?.deadlines, input.facts.deadlines],
    6,
  );
  const stepsAlreadyTaken = mergeUniqueStrings(
    [basePrior?.stepsAlreadyTaken, model?.stepsAlreadyTaken, input.facts.stepsAlreadyTaken],
    8,
  );

  const headline =
    model?.headline?.trim() ||
    basePrior?.headline?.trim() ||
    `${input.area.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase())}${subtype ? `: ${subtype}` : ""}`;

  const userGoal =
    model?.userGoal?.trim() ||
    input.facts.goal?.trim() ||
    basePrior?.userGoal?.trim() ||
    "Clarify options and next steps";

  const suggestedHelp = Array.from(
    new Set([
      ...(basePrior?.suggestedHelp || []),
      ...suggestedHelpFromRouting(input.routing),
      ...(model?.suggestedHelp || []),
    ]),
  );

  return {
    headline,
    category: {
      area: input.area,
      ...(subtype ? { subtype } : {}),
      nation: nationLabel,
    },
    parties,
    keyFacts: factCandidates,
    timeline,
    documents: {
      have: haveDocs,
      missing: missingDocs,
    },
    unknowns,
    userGoal,
    urgency: maxUrgency(basePrior?.urgency || "standard", input.routing.urgency),
    deadlines,
    stepsAlreadyTaken,
    suggestedHelp,
  };
}

const LOCATION_QUESTION_RE =
  /\b(town|postcode|post\s+code|city|where\s+(?:are\s+you|do\s+you\s+live|are\s+you\s+based)|which\s+part\s+of\s+the\s+uk)\b/i;

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function trimToMaxWords(text: string, maxWords = 80): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text.trim();
  const sentences = splitSentences(text);
  const kept: string[] = [];
  let count = 0;
  for (const s of sentences) {
    const sw = s.split(/\s+/).filter(Boolean).length;
    if (count + sw > maxWords) break;
    kept.push(s);
    count += sw;
  }
  if (kept.length > 0 && count >= Math.min(20, maxWords / 2)) {
    return kept.join(" ");
  }
  return `${words.slice(0, maxWords).join(" ").replace(/[,;:\-]+$/, "")}.`;
}

export function enforceReplyDiscipline(input: {
  reply: string;
  quickReplies?: string[];
  turnCount: number;
  hasChecklist: boolean;
  hasLocation: boolean;
  hasNation: boolean;
  hasDeadline: boolean;
  routing: HelpRouting;
  currentIsVague: boolean;
  escalated: boolean;
  clientWillAskLocation?: boolean;
}): { reply: string; quickReplies: string[] } {
  // 1. Strip repeated checklist blocks / numbered or bulleted lists from prose
  const lines = input.reply
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (!t) return true;
      if (/^(?:checklist|next\s+steps|action\s+plan)\s*:?\s*$/i.test(t)) return false;
      if (/^(?:[-•*]|\d+[.)])\s+/.test(t)) return false;
      return true;
    });
  let prose = lines
    .join(" ")
    .replace(/\b(?:Checklist|Next\s+steps)\s*:\s*[^.?!]*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  // 2. Strip duplicate or unwanted location questions from model output
  const sentences = splitSentences(prose);
  const stripLocationQuestions =
    input.hasLocation || input.currentIsVague || Boolean(input.clientWillAskLocation);
  let filteredSentences = stripLocationQuestions
    ? sentences.filter((s) => !(s.endsWith("?") && LOCATION_QUESTION_RE.test(s)))
    : sentences;

  // 3. Enforce question discipline after turn 2 or once a checklist exists
  const needsLocation =
    (input.routing.needsSolicitor || input.routing.needsMediator) &&
    !input.hasLocation &&
    !input.currentIsVague &&
    !input.clientWillAskLocation;
  const needsNation = !input.hasNation && !input.hasLocation && !input.currentIsVague;
  const needsUrgentDeadline = input.routing.urgency === "urgent" && !input.hasDeadline;
  const isSafety = input.routing.urgency === "emergency";

  const allowQuestion =
    !input.escalated &&
    (input.currentIsVague ||
      (input.turnCount <= 2 && !input.hasChecklist) ||
      needsLocation ||
      needsNation ||
      needsUrgentDeadline ||
      isSafety);

  let quickReplies = (input.quickReplies || []).map((q) => q.trim()).filter(Boolean);

  if (!allowQuestion) {
    const withoutQuestions = filteredSentences.filter((s) => !s.endsWith("?"));
    if (withoutQuestions.length > 0) {
      filteredSentences = withoutQuestions;
    }
    quickReplies = [];
  } else if (input.currentIsVague && !input.escalated) {
    // Always include "None of these" and "Not sure" on vague shaping options
    const base = quickReplies.filter(
      (q) => !/^(?:none of these|not sure)$/i.test(q) && !LOCATION_QUESTION_RE.test(q),
    );
    quickReplies = [...base.slice(0, 2), "None of these", "Not sure"];
  }

  prose = filteredSentences.join(" ").trim() || input.reply.trim();

  // 4. Enforce 80-word cap on prose
  prose = trimToMaxWords(prose, 80);

  return { reply: prose, quickReplies };
}

export function shouldShowCaseSummary(
  summary: CaseSummary | null | undefined,
  escalatedToSummary?: boolean,
): boolean {
  if (!summary) return false;
  if (escalatedToSummary) return true;
  return summary.category.area !== "other" && summary.keyFacts.length >= 3;
}

/** Stable FNV-1a 32-bit hash of normalized checklist text so ticks survive list refreshes. */
export function hashChecklistItem(text: string): string {
  const norm = text.trim().toLowerCase().replace(/\s+/g, " ");
  let hash = 0x811c9dc5;
  for (let i = 0; i < norm.length; i += 1) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `chk-${(hash >>> 0).toString(36)}`;
}
