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

// "will" as a noun only: determiners ("the/a will"), possessives ("father's will", "mum's will"),
// or a pronoun not followed by a bare verb ("his will" yes, "his will be"/"mum will evict" no).
const WILL_VERB_FOLLOW =
  "(?!\\s+(?:be|not|never|probably|definitely|evict|sack|dismiss|fire|take|make|get|go|come|have|do|try|kick|throw|stop|pay|give|want|need|let|call|send|serve|change|sell|move|tell|say|see|know|help|find|start|keep|put|lose|win|sue|report|charge|cut|refuse|chase|end|ask|text|ring|contact|visit|look|use)\\b)";
export const WILL_NOUN_RE = new RegExp(
  "\\b(?:" +
    "(?:the|a|an|last|valid|invalid|new|old|contested|disputed|signed|unsigned|copy\\s+of(?:\\s+the|\\s+a)?|contest(?:ing)?(?:\\s+a|\\s+the)?|challeng(?:e|ing)(?:\\s+a|\\s+the)?|left\\s+out\\s+of(?:\\s+a|\\s+the)?)\\s+will\\b" +
    "|(?:father|mother|dad|mum|mom|parent|grandmother|grandfather|gran|grandad|nan|husband|wife|partner|brother|sister|aunt|uncle)(?:'|\u2019)s\\s+will\\b" +
    "|(?:my|his|her|their|our)\\s+will\\b" + WILL_VERB_FOLLOW +
    "|wills?\\s+(?:and|&)\\s+probate\\b" +
    ")",
  "i",
);

const LEGAL_SIGNAL_RE =
  /\b(probate|estate|executor|beneficiary|inherit(?:ance|ed)?|landlord|tenant|evict|section\s*21|section\s*8|deposit|rent|disrepair|homeless|dismiss|fired|redundan|employer|tribunal|acas|wages?|harass|discriminat|divorce|child\s+arrangements?|custody|contact|maintenance|domestic\s+abuse|refund|faulty|trader|bailiff|debt|arrears|court|claim|solicitor|lawyer|mediator|mediation|legal\s+aid|free\s+advice|visa|asylum|immigration|arrest|police|criminal|charged|universal\s+credit|dwp|sanction|pip|benefit|school|ehcp|exclusion|injury|accident|negligence|neighbour|boundary|noise|caveat|intestacy)\w*\b/i;

export function isSmallTalk(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (LEGAL_SIGNAL_RE.test(cleaned) || WILL_NOUN_RE.test(cleaned)) return false;
  return SMALL_TALK_RE.test(cleaned);
}

export function isExplicitPersonRequest(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(need\s+a\s+(?:solicitor|lawyer|mediator)s?|speak\s+(?:to|with)\s+(?:a\s+)?(?:solicitor|lawyer|mediator|someone|adviser|advisor)s?|find\s+(?:me\s+)?(?:a\s+)?(?:solicitor|lawyer|mediator)s?|free\s+legal\s+advice|recommend\s+(?:a\s+)?(?:solicitor|lawyer|mediator)s?|can\s+i\s+talk\s+to\s+someone)\b/.test(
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
    /\b(section\s*21|section\s*8|evict\w*|possession\s+notice|landlord|tenant|tenancy|deposit|disrepair|homeless|housing\s+association|rent\s+arrears)\b/.test(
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
    /\b(employer|dismiss\w*|fired|redundan\w*|workplace|wages?|payslip|tribunal|acas|grievance|unfair\s+dismissal|zero\s+hours|employment|job\s+offer|offer\s+letter|recruitment|first\s+officer|contract\s+of\s+employment|unable\s+to\s+proceed\s+with\s+(?:your\s+)?recruitment|had\s+not\s+started|before\s+(?:i|he|she|they)\s+started|conflict\s+of\s+interest\s+policy)\b/.test(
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

/**
 * Decide the case area for this turn. Once an area is established it sticks: a short follow-up
 * ("no", "cant find her", "no notification") never switches it, and the model's guessed area never
 * overrides it. Only a substantive new message whose own words clearly point at another area switches.
 */
export function resolveCaseArea(input: {
  story: string;
  latestMessage: string;
  modelArea?: CaseArea | null;
  priorArea?: CaseArea | null;
}): CaseArea {
  const prior = input.priorArea && input.priorArea !== "other" ? input.priorArea : null;
  if (prior) {
    const latest = (input.latestMessage || "").trim();
    const latestArea = classifyCaseArea(latest);
    const words = latest.split(/\s+/).filter(Boolean).length;
    if (latestArea !== "other" && latestArea !== prior && words >= 6) return latestArea;
    return prior;
  }
  const deterministic = classifyCaseArea(input.story);
  if (deterministic !== "other") return deterministic;
  return input.modelArea && input.modelArea !== "other" ? input.modelArea : "other";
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
    if (/\b(job\s+offer|offer\s+letter|recruitment|had\s+not\s+started|before\s+(?:i|he|she|they)\s+started|unable\s+to\s+proceed)\b/.test(t)) {
      return "job offer withdrawn";
    }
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

const ESTATE_DISPUTE_RE =
  /\b(disput\w*|disagree\w*|argu\w*|fall(?:ing|en)?\s+out|fell\s+out|contest\w*|challeng\w*|refus\w*|won'?t\s+(?:share|show|tell|give|pay|let|speak|talk|respond|reply)|not\s+(?:sharing|communicating|responding|replying)|ignor\w*|withh[oe]ld\w*|excluded|cut\s+(?:me|us)\s+out|left\s+(?:me|us)\s+out|sole\s+beneficiary|unfair|undue\s+influence|capacity|dementia|changed\s+(?:his|her|the)\s+will|fight\w*|selling\s+the\s+house\s+without)\b/i;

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
  // A dispute found on an earlier turn stays found (the story window can be short on later turns).
  const estateFamilyDispute =
    input.area === "wills-probate" &&
    ((RELATIVE_RE.test(t) && ESTATE_DISPUTE_RE.test(t)) || Boolean(stickyPrior?.needsMediator));
  if (estateFamilyDispute) {
    needsFreeAdvice = true;
    needsMediator = true;
    needsSolicitor = true;
    reasons.add("There is a dispute with a family member over an estate");
  }
  if (input.area === "employment" && !/\b(tribunal\s+claim\s+issued|et1\s+submitted)\b/i.test(t)) {
    needsFreeAdvice = true;
    reasons.add("ACAS early conciliation usually comes before an employment tribunal claim");
  }
  if (/\bmediat/i.test(input.latestMessage) && !/\b(domestic\s+abuse|domestic\s+violence)\b/i.test(t)) {
    needsMediator = true;
    reasons.add("You asked about mediation");
  }
  // Mediator scope: probate only for a family dispute over the estate; employment goes to ACAS, not a mediator.
  const askedForMediation =
    /\bmediat/i.test(input.latestMessage) || reasons.has("You asked about mediation");
  if (!askedForMediation) {
    if (input.area === "employment" || (input.area === "wills-probate" && !estateFamilyDispute)) {
      needsMediator = false;
      reasons.delete("There is a dispute with a family member over an estate");
    }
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

/** True when text has substantial non-Latin letters (e.g. Welsh, Polish, Arabic script). */
export function hasNonLatinScript(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length < 4) return false;
  const nonLatin = letters.replace(/[A-Za-z]/g, "");
  return nonLatin.length / letters.length >= 0.35;
}

/**
 * Heuristic for Latin-script languages other than English (Polish, Spanish, French, Welsh, etc.).
 * Used so groundChecklist does not empty multilingual checklists against an English corpus.
 */
export function looksNonEnglishLatin(text: string): boolean {
  if (hasNonLatinScript(text)) return true;
  const lower = text.toLowerCase();
  // Diacritics common in European languages.
  if (/[àáâãäåæçèéêëìíîïñòóôõöùúûüýÿąćęłńśźżŵŷ]/i.test(lower)) return true;
  // High-signal non-English function words (avoid matching short English fragments).
  return /\b(por favor|siguiente|contacto|skontaktuj|skontaktować|skontaktuj się|proszę|veuillez|contacter|cysylltwch|gyda|ayuda|ajuda|hilfe|contatta|contattare|prämiert|beneficios|prestazioni)\b/i.test(
    lower,
  );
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

    // 2. Grounding check: require >=2 overlapping meaningful tokens (or >=50% overlap on very short 1-2 token items).
    // Skip English-token grounding when the step is clearly in another language (Latin or not):
    // otherwise non-English checklist items are dropped against an English corpus.
    if (checkGrounding && !hasNonLatinScript(item) && !looksNonEnglishLatin(item)) {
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

/** Escalate on the second consecutive vague answer, and only once per chat. */
export function shouldEscalateVague(
  priorVagueTurns: number,
  currentIsVague: boolean,
  alreadyEscalated = false,
): boolean {
  return !alreadyEscalated && currentIsVague && priorVagueTurns >= 1;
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

const DOC_WORD_RE =
  /\b(certificate|will|letter|notice|contract|tenancy|agreement|statement|receipt|invoice|email|photo|report|record|records|medical|bank|mortgage|deed|order|payslip|p45|p60|grant|probate|id|identity|passport|licen[cs]e|evidence|messages?|texts?|documents?|paperwork|forms?|application|policy|accounts?)\b/i;

/** Split model/user document strings on newlines and sentence breaks; keep only document-like pieces. */
function cleanDocList(items: string[]): string[] {
  const pieces: string[] = [];
  for (const raw of items) {
    for (const part of String(raw || "").split(/\n+|(?<=[.;!?])\s+/)) {
      const val = part.replace(/[.;!?]+$/, "").trim();
      if (val && val.length <= 80 && DOC_WORD_RE.test(val)) pieces.push(val);
    }
  }
  const out: string[] = [];
  for (const doc of pieces) {
    const idx = out.findIndex((o) => docMatches(o, doc));
    if (idx === -1) out.push(doc);
    else if (doc.length > out[idx]!.length) out[idx] = doc;
  }
  return out;
}

function extractDocsUserSaysMissing(story: string): string[] {
  const found: string[] = [];
  const re =
    /\b(?:i\s+(?:don'?t|do\s+not)\s+have|i\s+haven'?t\s+got|i\s+have\s+no|i\s+lost|(?:just\s+)?not|no|without|missing)\s+(?:a\s+|the\s+|any\s+|my\s+|his\s+|her\s+)?((?:copy\s+of\s+(?:the\s+)?)?[a-z][a-z\s]{2,40}?)(?=[.,;!?]|\s+(?:and|but|yet)\b|$)/gim;
  let match: RegExpExecArray | null;
  while ((match = re.exec(story)) !== null) {
    const candidate = match[1]?.trim();
    if (
      candidate &&
      DOC_WORD_RE.test(candidate) &&
      !/\b(sure|idea|notification|completing|leaving|serving|working|taking)\b/i.test(candidate)
    ) {
      found.push(candidate.charAt(0).toUpperCase() + candidate.slice(1));
    }
  }
  return found;
}

const PARTY_USER_RE = /\b(user|me|myself|you|client|claimant)\b/i;
const PARTY_DECEASED_RE = /\b(deceased|late|passed|died|dead)\b/i;
const PARTY_RELATION_WORDS: Array<[RegExp, string]> = [
  [/\b(sister|stepsister)\b/i, "Sister"],
  [/\b(brother|stepbrother)\b/i, "Brother"],
  [/\b(father|dad)\b/i, "Father"],
  [/\b(mother|mum|mom)\b/i, "Mother"],
  [/\b(son)\b/i, "Son"],
  [/\b(daughter)\b/i, "Daughter"],
  [/\b(husband)\b/i, "Husband"],
  [/\b(wife)\b/i, "Wife"],
  [/\b(ex[- ]?(?:partner|husband|wife|spouse)|ex)\b/i, "Ex-partner"],
  [/\b(partner)\b/i, "Partner"],
  [/\b(grandmother|gran|nan)\b/i, "Grandmother"],
  [/\b(grandfather|grandad)\b/i, "Grandfather"],
  [/\b(aunt)\b/i, "Aunt"],
  [/\b(uncle)\b/i, "Uncle"],
  [/\b(landlord|landlady|letting\s+agent)\b/i, "Landlord"],
  [/\b(employer|manager|boss)\b/i, "Employer"],
  [/\b(neighbour|neighbor)\b/i, "Neighbour"],
  [/\b(children|child|kids?)\b/i, "Children"],
];
const PARTY_ROLE_DESCRIPTORS: Array<[RegExp, string]> = [
  [/\bexecutor\b/i, "executor"],
  [/\badministrator\b/i, "administrator"],
  [/\bsole\s+beneficiary\b/i, "sole beneficiary"],
  [/\bbeneficiary\b/i, "beneficiary"],
  [/\bestranged\b/i, "estranged"],
];

// Words in the user's story that evidence a party or descriptor ("only what the user said").
const PARTY_EVIDENCE: Record<string, RegExp> = {
  sister: /\b(sister|stepsister|sibling)\b/i,
  brother: /\b(brother|stepbrother|sibling)\b/i,
  father: /\b(father|dad|daddy)\b/i,
  mother: /\b(mother|mum|mom|mummy)\b/i,
  "ex-partner": /\bex\b|\bex[- ](?:partner|husband|wife|spouse)\b/i,
  children: /\b(child|children|kids?|son|daughter)\b/i,
  landlord: /\b(landlord|landlady|letting\s+agent|agent)\b/i,
  employer: /\b(employer|boss|manager|work|job|dismiss\w*|fired|sacked)\b/i,
  deceased: /\b(died|passed|late|deceased|death)\b/i,
  executor: /\bexecut(?:or|rix)\b/i,
  administrator: /\badministrator\b/i,
  beneficiary: /\bbeneficiar(?:y|ies)\b/i,
  "sole beneficiary": /\bsole\s+beneficiary\b/i,
  estranged: /\bestrang\w*\b/i,
};

function partyEvidenced(word: string, story: string): boolean {
  const key = word.toLowerCase();
  const re = PARTY_EVIDENCE[key];
  if (re) return re.test(story);
  const toks = meaningfulTokens(word);
  if (toks.length === 0) return true;
  const st = story.toLowerCase();
  return toks.some((t) => st.includes(t.replace(/s$/, "")));
}

/**
 * Collapse "executor/sister", "sister", "sister, executor" into one party: role + relationship.
 * Drops parties and descriptors the user never mentioned, and folds a bare "Executor" into the
 * relative the story names as executor.
 */
function normaliseParties(
  parties: Array<{ role: string; relationship?: string }>,
  story = "",
): Array<{ role: string; relationship?: string }> {
  const order: string[] = [];
  const byKey = new Map<string, { role: string; descriptors: string[] }>();
  for (const p of parties) {
    const roleText = (p.role || "").trim();
    if (!roleText) continue;
    const relText = (p.relationship || "").trim();
    const both = `${roleText} ${relText}`;
    let key: string;
    let role: string;
    const relation = PARTY_RELATION_WORDS.find(([re]) => re.test(roleText));
    if (PARTY_USER_RE.test(roleText)) {
      key = "user";
      role = "User";
    } else if (relation) {
      key = relation[1].toLowerCase();
      role = relation[1];
    } else {
      const roleDesc = PARTY_ROLE_DESCRIPTORS.find(([re]) => re.test(roleText));
      const deceased = PARTY_DECEASED_RE.test(roleText);
      role = deceased ? "Deceased" : roleDesc ? roleDesc[1].replace(/^\w/, (c) => c.toUpperCase()) : roleText;
      key = normaliseKey(role);
    }
    const descriptors: string[] = [];
    if (key !== "user" && PARTY_DECEASED_RE.test(both)) descriptors.push("deceased");
    for (const [re, label] of PARTY_ROLE_DESCRIPTORS) {
      if (re.test(both) && label.toLowerCase() !== role.toLowerCase()) descriptors.push(label);
    }
    if (relText) descriptors.push(relText);
    const existing = byKey.get(key);
    if (!existing) {
      order.push(key);
      byKey.set(key, { role, descriptors });
    } else {
      existing.descriptors.push(...descriptors);
    }
  }
  // "deceased" + relation word (e.g. "Deceased" and "Father") describe the same person: fold Deceased into the relative
  const deceasedEntry = byKey.get("deceased");
  if (deceasedEntry) {
    const relKeys = order.filter((k) => k !== "user" && k !== "deceased");
    const target = relKeys.find((k) => byKey.get(k)!.descriptors.includes("deceased"));
    if (target) {
      byKey.get(target)!.descriptors.push(...deceasedEntry.descriptors);
      byKey.delete("deceased");
    }
  }
  if (story) {
    // "my late father" / "deceased mum": mark that relative as deceased.
    for (const k of order) {
      const relRe = PARTY_EVIDENCE[k];
      const entry = byKey.get(k);
      if (!relRe || !entry || ["deceased", "executor", "administrator", "beneficiary", "sole beneficiary", "estranged"].includes(k)) continue;
      if (new RegExp(`(?:late|deceased)\\s+(?:${relRe.source})`, "i").test(story) && !entry.descriptors.includes("deceased")) {
        entry.descriptors.push("deceased");
      }
    }
    // Fold bare role parties (Executor / Administrator / Beneficiary) into the relative the story ties them to.
    for (const roleKey of ["executor", "administrator", "beneficiary", "sole beneficiary"]) {
      const bare = byKey.get(roleKey);
      if (!bare) continue;
      const relKey = order.find((k) => {
        if (k === roleKey || k === "user" || k === "deceased" || !byKey.has(k)) return false;
        // The deceased is not the executor of their own will.
        if (byKey.get(k)!.descriptors.some((d) => /deceased/i.test(d))) return false;
        const relRe = PARTY_EVIDENCE[k];
        const roleRe = PARTY_EVIDENCE[roleKey];
        if (!relRe || !roleRe) return false;
        return story.split(/[.!?\n]+/).some((sentence) => relRe.test(sentence) && roleRe.test(sentence));
      });
      if (relKey) byKey.get(relKey)!.descriptors.push(roleKey, ...bare.descriptors);
      byKey.delete(roleKey);
    }
    // "User is a beneficiary" only when the user said so.
    const userEntry = byKey.get("user");
    if (userEntry && !/\bi\s*(?:am|'m)\s+(?:a|the|one\s+of\s+the)\s+(?:sole\s+)?beneficiar|\b(?:named|left\s+\w+)\s+in\s+the\s+will\b/i.test(story)) {
      userEntry.descriptors = userEntry.descriptors.filter((d) => !/beneficiar/i.test(d));
    }
  }
  const out: Array<{ role: string; relationship?: string }> = [];
  for (const key of order) {
    const entry = byKey.get(key);
    if (!entry) continue;
    if (story && key !== "user" && !partyEvidenced(key, story)) continue;
    const descs: string[] = [];
    for (const d of entry.descriptors) {
      if (story && !partyEvidenced(d, story)) continue;
      const nd = normaliseKey(d);
      if (!nd) continue;
      if (descs.some((x) => normaliseKey(x).includes(nd))) continue;
      for (let i = descs.length - 1; i >= 0; i -= 1) {
        if (nd.includes(normaliseKey(descs[i]!))) descs.splice(i, 1);
      }
      descs.push(d);
    }
    out.push({ role: entry.role, ...(descs.length ? { relationship: descs.join("; ") } : {}) });
  }
  return out.slice(0, 6);
}

const FACT_SYNONYMS: Record<string, string> = {
  held: "hold", holds: "hold", holding: "hold", has: "hold", have: "hold", got: "hold",
  estranged: "estrang", estrangement: "estrang",
  tried: "try", attempted: "try", attempt: "try", attempts: "try",
  agreement: "arrang", agreements: "arrang", arrangement: "arrang", arrangements: "arrang",
  orders: "order", exists: "exist", established: "exist",
  whereabouts: "locat", location: "locat", located: "locat", where: "locat", address: "locat",
  executor: "executor", executors: "executor", father: "father", dad: "father", mother: "mother", mum: "mother",
};

function factTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .map((w) => FACT_SYNONYMS[w] || w)
      .filter(
        (w) =>
          w.length >= 3 &&
          !STOPWORDS.has(w) &&
          !["user", "users", "late", "is", "are", "the", "whether", "showing", "details", "status", "any", "yet", "provided"].includes(w),
      )
      .map((w) => w.replace(/ies$/, "y").replace(/(?:'s|s)$/, "")),
  );
}

/** Drop key facts that repeat another fact (same or subset tokens); keep the more informative one. */
function dedupeFacts(facts: string[], max: number): string[] {
  const out: string[] = [];
  const toks: Array<Set<string>> = [];
  for (const raw of facts) {
    const f = raw.trim();
    if (!f || /^document\s+held\s*:/i.test(f)) continue;
    const t = factTokens(f);
    if (t.size === 0) continue;
    let dupIdx = -1;
    for (let i = 0; i < out.length; i += 1) {
      const o = toks[i]!;
      const inter = Array.from(t).filter((x) => o.has(x)).length;
      const union = new Set([...t, ...o]).size;
      const minSize = Math.min(t.size, o.size);
      if (
        inter === t.size ||
        inter === o.size ||
        inter / union >= 0.6 ||
        (minSize >= 3 && inter / minSize >= 0.66)
      ) {
        dupIdx = i;
        break;
      }
    }
    if (dupIdx === -1) {
      out.push(f);
      toks.push(t);
    } else if (t.size > toks[dupIdx]!.size) {
      out[dupIdx] = f;
      toks[dupIdx] = t;
    }
  }
  return out.slice(0, max);
}

const DOC_CONFIRM_NOUN_RE =
  /\b(certificate|will|letter|notice|contract|tenancy|agreement|statement|receipt|invoice|email|photo|report|record|medical|bank|mortgage|deed|order|payslip|p45|p60|offer\s+letter|refusal|policy|approvals?)\b/i;

function extractDocsUserConfirmedHaving(story: string): string[] {
  const found: string[] = [];
  const re =
    /\b(?:i\s+(?:have|got|'ve\s+got|do\s+have|already\s+have)|we\s+have|he\s+has|she\s+has|they\s+have|he\s+received|she\s+received|they\s+received|received|got|sent)\s+(?:a\s+|the\s+|his\s+|her\s+|my\s+|their\s+|copies?\s+of\s+(?:the\s+)?)?([a-z][a-z\s]{3,50}?)(?=[.,;!?]|\s+(?:and|but|though|although|not|however)\b|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(story)) !== null) {
    const candidate = match[1]?.trim();
    if (candidate && DOC_CONFIRM_NOUN_RE.test(candidate)) {
      found.push(candidate.charAt(0).toUpperCase() + candidate.slice(1));
    }
  }
  // Affirmative answers that quote a refusal / formal notice email.
  if (
    /\b(yes|yeah|yep|he\s+has|she\s+has|they\s+have|he\s+did|received)\b/i.test(story) &&
    /\b(formal\s+(?:email|notice|letter)|refusal\s+email|unable\s+to\s+proceed|approvals?\s+required|section\s*\d+)\b/i.test(
      story,
    )
  ) {
    found.push("Formal refusal email");
    found.push("Formal notice");
  }
  if (/\boffer\s+letter\b/i.test(story)) found.push("Offer letter");
  if (/\b(hr\s+pol|conflict\s+of\s+interest\s+policy)\b/i.test(story)) {
    found.push("Conflict of interest policy");
  }
  return found;
}

/**
 * When the assistant asked about a document and the user affirms, treat that
 * document as held and drop it from unknowns / missing.
 */
export function docsConfirmedByAffirmativeAnswer(
  latestMessage: string,
  priorAssistantTexts: string[],
  priorUnknowns: string[] = [],
  priorMissing: string[] = [],
): string[] {
  const latest = (latestMessage || "").trim();
  if (!latest) return [];
  const affirmative =
    /^(yes|yeah|yep|correct|that's right|that is right|he has|she has|they have|he did|she did|received|got it)\b/i.test(
      latest,
    ) ||
    /\b(yes[,.]?\s+.{0,40}\b(email|letter|notice|contract|certificate|will)\b)/i.test(latest);
  if (!affirmative && !/\b(formal\s+(?:email|notice|letter)|refusal\s+email)\b/i.test(latest)) {
    return [];
  }

  const candidates = [...priorUnknowns, ...priorMissing];
  const lastAsk = [...priorAssistantTexts].reverse().find((t) => /\?/.test(t)) || "";
  const askDocs: string[] = [];
  for (const chunk of splitSentences(lastAsk)) {
    if (!chunk.endsWith("?")) continue;
    if (
      /\b(formal\s+(?:notice|letter|email)|termination\s+notice|death\s+certificate|offer\s+letter|copy\s+of\s+the\s+will|contract|refusal)\b/i.test(
        chunk,
      )
    ) {
      const m = chunk.match(
        /\b((?:formal\s+)?(?:termination\s+)?(?:notice|letter|email)|death\s+certificate|offer\s+letter|copy\s+of\s+the\s+will|contract|refusal(?:\s+email)?)\b/i,
      );
      if (m?.[1]) askDocs.push(m[1].charAt(0).toUpperCase() + m[1].slice(1));
    }
  }

  const confirmed: string[] = [];
  for (const doc of [...askDocs, ...candidates]) {
    if (!doc) continue;
    const matchesAsk = askDocs.some((a) => docMatches(doc, a));
    const matchesPrior = candidates.some((c) => docMatches(doc, c));
    if (matchesAsk || (affirmative && matchesPrior && DOC_CONFIRM_NOUN_RE.test(doc))) {
      confirmed.push(doc);
    }
  }
  if (affirmative && /\b(formal|refusal|notice|email)\b/i.test(latest + " " + lastAsk)) {
    confirmed.push("Formal notice");
  }
  return cleanDocList(confirmed);
}

export function buildNeutralCaseSummary(input: {
  modelSummary?: CaseSummary | null;
  facts: CaseFacts;
  area: CaseArea;
  nation: Nation | null;
  story: string;
  routing: HelpRouting;
  priorSummary?: CaseSummary | null;
  /** Recent assistant turns (for yes/no answers that confirm a document they asked about). */
  priorAssistantTexts?: string[];
  latestMessage?: string;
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

  const userSaidMissing = /\b(missing|don'?t\s+have|do\s+not\s+have|haven'?t\s+got|lost|no\s+copy)\b/i.test(input.story);
  let dedupedFacts = dedupeFacts(
    factCandidates.filter((f) => userSaidMissing || !/\b(missing|not\s+provided)\b/i.test(f)),
    12,
  );
  // "Date mentioned: 3 months ago" repeats a fact that already carries the date.
  dedupedFacts = dedupedFacts.filter((f) => {
    const m = f.match(/^(?:date|amount)\s+mentioned\s*:\s*(.+)$/i);
    if (!m) return true;
    const needle = normaliseKey(m[1]!);
    return !dedupedFacts.some((o) => o !== f && normaliseKey(o).includes(needle));
  });
  // A verbatim "User said" line is only a fallback for thin summaries.
  if (dedupedFacts.filter((f) => !/^user\s+said:/i.test(f)).length >= 3) {
    dedupedFacts = dedupedFacts.filter((f) => !/^user\s+said:/i.test(f));
  }
  dedupedFacts = dedupedFacts.slice(0, 8);
  const anyDocHeld =
    (input.facts.documentsHeld || []).length > 0 ||
    (basePrior?.documents?.have || []).length > 0 ||
    (model?.documents?.have || []).length > 0 ||
    extractDocsUserConfirmedHaving(input.story).length > 0;
  if (anyDocHeld) {
    dedupedFacts = dedupedFacts.filter((f) => !/^no\s+documents?\b/i.test(f.trim()));
  }
  factCandidates.length = 0;
  factCandidates.push(...dedupedFacts);

  if (factCandidates.length < 3) {
    for (const line of storyLines) {
      if (factCandidates.length >= 4) break;
      const raw = line.length > 130 ? `${line.slice(0, 127)}…` : line;
      const clipped = `User said: "${raw}"`;
      if (!factCandidates.some((f) => normaliseKey(f) === normaliseKey(clipped))) {
        factCandidates.push(clipped);
      }
    }
  }

  // Merge parties incrementally so prior roles (e.g. "User") and relationships (e.g. "estranged") are preserved
  const partyMap = new Map<string, { role: string; relationship?: string }>();
  const allParties: Array<{ role: string; relationship?: string }> = [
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
  const parties = normaliseParties(Array.from(partyMap.values()), input.story);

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
  const qaConfirmedHave = docsConfirmedByAffirmativeAnswer(
    input.latestMessage || "",
    input.priorAssistantTexts || [],
    basePrior?.unknowns || [],
    basePrior?.documents?.missing || [],
  );
  const haveCandidates = cleanDocList(
    mergeUniqueStrings(
      [
        basePrior?.documents?.have,
        model?.documents?.have,
        input.facts.documentsHeld,
        storyConfirmedHave,
        qaConfirmedHave,
      ],
      20,
    ),
  );
  // Hedged entries ("will (unknown if user has a copy)") are not confirmed: they are unknowns.
  const HEDGED_DOC_RE = /\b(unknown|unsure|not\s+sure|unclear|asked\s+about|maybe|possibly|unconfirmed|if\s+(?:user|they)\s+ha(?:s|ve))\b|\?/i;
  const hedgedDocs = haveCandidates
    .filter((d) => HEDGED_DOC_RE.test(d))
    .map((d) => d.replace(/\s*\([^)]*\)\s*/g, " ").trim());
  const haveDocs = haveCandidates.filter((d) => !HEDGED_DOC_RE.test(d)).slice(0, 10);
  // Only list a document as missing when the user said they don't have it; otherwise it is an unknown.
  const userSaysMissing = extractDocsUserSaysMissing(input.story);
  const rawMissing = cleanDocList(
    mergeUniqueStrings([basePrior?.documents?.missing, model?.documents?.missing], 20),
  );
  const notHave = (doc: string) =>
    !haveDocs.some((hDoc) => {
      if (docMatches(doc, hDoc)) return true;
      const ht = factTokens(hDoc);
      const dt = factTokens(doc);
      return ht.size > 0 && Array.from(ht).every((t) => dt.has(t)) && dt.size <= ht.size + 1;
    });
  const missingDocs = cleanDocList([
    ...rawMissing.filter((m) => userSaysMissing.some((u) => docMatches(m, u))),
    ...userSaysMissing,
  ])
    .filter(notHave)
    .slice(0, 8);
  const unconfirmedDocs = rawMissing.filter(
    (m) => notHave(m) && !missingDocs.some((d) => docMatches(m, d)),
  );

  const unknownsRaw = mergeUniqueStrings(
    [basePrior?.unknowns, model?.unknowns, input.facts.missing, unconfirmedDocs, hedgedDocs],
    20,
  ).filter((u) => notHave(u) && !missingDocs.some((d) => docMatches(u, d)));
  const unknowns = dedupeFacts(unknownsRaw, 5);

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
  /\b(town|postcode|post\s+code|city|where\s+(?:are\s+you|do\s+you\s+live|are\s+you\s+based)|which\s+part\s+of\s+the\s+uk|what\s+area\s+(?:are\s+you|do\s+you)|which\s+area\s+(?:are\s+you|do\s+you)|where\s+in\s+the\s+uk|england|wales|scotland|northern\s+ireland)\b/i;

/** Inline "Next steps include…" lists duplicate the checklist card. */
const NEXT_STEPS_SENTENCE_RE =
  /^(?:(?:your\s+)?next\s+steps?\s+(?:include|includes|are|would\s+be|could\s+be|might\s+be)\b|next,\s|as\s+next\s+steps\b)/i;

/** True when an earlier assistant turn already asked for a town, postcode or UK nation. */
export function locationWasAsked(assistantTexts: string[]): boolean {
  return assistantTexts.some((t) =>
    splitSentences(t).some((s) => s.endsWith("?") && LOCATION_QUESTION_RE.test(s)),
  );
}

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
  /** A town/postcode/nation question was already asked earlier in the chat: never ask again. */
  locationAsked?: boolean;
  /** Vague escalation already fired on an earlier turn: answer, don't probe. */
  alreadyEscalated?: boolean;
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
    input.hasLocation ||
    input.currentIsVague ||
    Boolean(input.clientWillAskLocation) ||
    Boolean(input.locationAsked);
  const isLocationQuestion = (s: string) => s.endsWith("?") && LOCATION_QUESTION_RE.test(s);
  const strippedLocationQuestion = stripLocationQuestions && sentences.some(isLocationQuestion);
  let filteredSentences = (
    stripLocationQuestions ? sentences.filter((s) => !isLocationQuestion(s)) : sentences
  ).filter((s) => !NEXT_STEPS_SENTENCE_RE.test(s));

  // 3. Enforce question discipline after turn 2 or once a checklist exists
  const needsLocation =
    (input.routing.needsSolicitor || input.routing.needsMediator) &&
    !input.hasLocation &&
    !input.currentIsVague &&
    !input.clientWillAskLocation &&
    !input.locationAsked;
  // Ask for the nation at most once, early on; an unknown nation never reopens questions later.
  const needsNation =
    !input.hasNation &&
    !input.hasLocation &&
    !input.currentIsVague &&
    !input.locationAsked &&
    input.turnCount <= 2;
  const needsUrgentDeadline = input.routing.urgency === "urgent" && !input.hasDeadline;
  const isSafety = input.routing.urgency === "emergency";

  const allowQuestion =
    !input.escalated &&
    !(input.alreadyEscalated && input.currentIsVague) &&
    (input.currentIsVague ||
      (input.turnCount <= 2 && !input.hasChecklist) ||
      needsLocation ||
      needsNation ||
      needsUrgentDeadline ||
      isSafety);

  // Chips that answered a stripped location question ("London", "Manchester") go with it.
  let quickReplies = strippedLocationQuestion
    ? []
    : (input.quickReplies || []).map((q) => q.trim()).filter(Boolean);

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
  if (summary.suggestedHelp?.includes("solicitor") && summary.keyFacts.length >= 1) return true;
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
