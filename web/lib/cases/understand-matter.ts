/**
 * One understanding step for Ask the Shaman.
 *
 * First substantive message (and later merges) should produce a single structured
 * read of the matter: kind, area, subtype, goal, urgency, unknowns, and signals
 * that change who can help. Downstream reply, sources, noted matter type, summary,
 * open questions, and Who can help should all consume this instead of guessing alone.
 */

import type { CaseArea } from "@/lib/cases/advocate-types";
import type { DisputeKind } from "@/lib/cases/dispute-context";

export type MatterUrgency = "standard" | "urgent" | "emergency";

export type LandlordTypeSignal = "private" | "social" | "unknown";

export type MatterSignals = {
  landlordType: LandlordTypeSignal;
  evictionRisk: boolean;
  possessionHearing: boolean;
  securityRisk: boolean;
  repairIssue: boolean;
  reportedMentioned: boolean;
  vulnerabilityMentioned: boolean;
};

export type MatterUnderstanding = {
  /** Normalised story used for classification (typos expanded). */
  normalisedStory: string;
  disputeKind: DisputeKind;
  caseArea: CaseArea;
  subtype?: string;
  /** What the user wants fixed or achieved, not a next-step tip. */
  goal: string;
  urgency: MatterUrgency;
  /** Qualifying unknowns that change who can help or next steps. */
  unknowns: string[];
  /** One or two conversational questions to ask next. */
  qualifyingQuestions: string[];
  signals: MatterSignals;
  /** Short matter label for "What I've noted so far". */
  matterLabel: string;
};

/** Common UK chat typos and informal spellings → canonical tokens. */
const TYPO_MAP: Array<[RegExp, string]> = [
  [/\blandlod\b/gi, "landlord"],
  [/\blandord\b/gi, "landlord"],
  [/\blandloard\b/gi, "landlord"],
  [/\blandlor\b/gi, "landlord"],
  [/\blanlord\b/gi, "landlord"],
  [/\btenent\b/gi, "tenant"],
  [/\btennant\b/gi, "tenant"],
  [/\beviciton\b/gi, "eviction"],
  [/\bevicit\w*\b/gi, "eviction"],
  [/\bwont\b/gi, "won't"],
  [/\bcant\b/gi, "can't"],
  [/\bdont\b/gi, "don't"],
  [/\bim\b/gi, "I'm"],
  [/\bu\b/gi, "you"],
  [/\bur\b/gi, "your"],
  [/\bsolictor\b/gi, "solicitor"],
  [/\bsoliciter\b/gi, "solicitor"],
  [/\bcounsil\b/gi, "council"],
  [/\bhousing assoc(?:iation)?\b/gi, "housing association"],
  [/\bha\b(?=\s+(?:landlord|won't|wont|refuses?))/gi, "housing association"],
];

export function normaliseUserStory(story: string): string {
  let out = story.replace(/\s+/g, " ").trim();
  for (const [re, replacement] of TYPO_MAP) {
    out = out.replace(re, replacement);
  }
  return out;
}

/** UI chip / button text that must never become a key fact. */
export function isUiActionText(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^tell me more about\b/i.test(t)) return true;
  if (/^user said:\s*"?\s*tell me more about\b/i.test(t)) return true;
  if (/^add my town for local matches$/i.test(t)) return true;
  if (/^show me free services$/i.test(t)) return true;
  if (/^(none of these|not sure|online or phone is fine)$/i.test(t)) return true;
  return false;
}

function looksLikeNextStepGoal(goal: string): boolean {
  return /\b(document|write\s+down|keep\s+records?|note\s+(?:each|every)|log\s+(?:each|every)|photograph|take\s+photos?)\b/i.test(
    goal,
  );
}

function inferHousingGoal(t: string): string {
  if (/\b(deposit|bond)\b/.test(t)) return "Get the tenancy deposit returned or resolved";
  if (/\b(section\s*21|section\s*8|evict|possession|notice to quit)\b/.test(t)) {
    return "Challenge or respond to the eviction or possession notice";
  }
  if (/\b(homeless|nowhere to (?:go|sleep)|locked out)\b/.test(t)) {
    return "Secure safe housing tonight";
  }
  if (/\b(disrepair|damp|mould|repairs?|won't fix|wont fix|broken|front door|back door|boiler|heating|leak)\b/.test(t)) {
    return "Get the landlord to carry out the repair";
  }
  return "Resolve the housing problem with the landlord";
}

function inferGoal(area: CaseArea, kind: DisputeKind, t: string): string {
  const explicit = t.match(
    /\b(?:i want(?: to)?|i need(?: to)?|trying to|goal is to|so i can)\s+([^.!?]{5,90})/i,
  );
  if (explicit?.[1] && !looksLikeNextStepGoal(explicit[1])) {
    return explicit[1].trim().replace(/^to\s+/i, "");
  }
  if (area === "housing" || kind === "housing") return inferHousingGoal(t);
  if (area === "employment" || kind === "employment") {
    if (/\b(wages?|pay|holiday pay)\b/.test(t)) return "Recover unpaid wages or holiday pay";
    if (/\b(dismiss|fired|redundan)\b/.test(t)) return "Challenge the dismissal or redundancy";
    return "Resolve the workplace dispute";
  }
  if (area === "debt" || kind === "debt") return "Get control of the debt and stop harmful collection";
  if (area === "benefits" || kind === "benefits") return "Challenge or fix the benefits decision";
  if (area === "consumer" || kind === "consumer") return "Get a refund, repair, or trader response";
  if (area === "family" || kind === "divorce") return "Sort out the family or separation issue";
  if (area === "wills-probate") return "Clarify the estate and next probate steps";
  if (kind === "neighbour") return "Resolve the neighbour dispute";
  return "Clarify options and get the right help";
}

function detectLandlordType(t: string): LandlordTypeSignal {
  if (/\b(council|local authority|housing association|housing assoc|social landlord|almo|registered provider)\b/.test(t)) {
    return "social";
  }
  if (/\b(private landlord|private rented|assured shorthold|ast\b|letting agent)\b/.test(t)) {
    return "private";
  }
  return "unknown";
}

function detectDisputeKindFromNormalised(t: string): DisputeKind {
  if (
    /\b(divorce|dissolution|separat(?:e|ing|ion)|ex[- ]?(?:husband|wife|spouse|partner)|end(?:ing)? (?:our |the )?marriage)\b/.test(t) ||
    (/\bex\b/.test(t) && /\b(kids?|children|child|contact|custody)\b/.test(t))
  ) {
    return "divorce";
  }
  if (
    /\b(landlord|tenant|tenancy|deposit|evict|eviction|rent arrears|housing association|section 21|section 8|disrepair|damp|mould|repairs?|homeless|council housing|front door|back door|boiler)\b/.test(
      t,
    )
  ) {
    return "housing";
  }
  if (
    /\b(employer|boss|dismiss\w*|sacked|sack(?:ed|ing)?|fired|redundan\w*|workplace|wages?|payslip|tribunal|acas|overtime|grievance)\b/.test(
      t,
    )
  ) {
    return "employment";
  }
  if (/\b(refund|faulty|bought|seller|delivery|consumer|guarantee|warranty)\b/.test(t)) {
    return "consumer";
  }
  if (
    /\b(universal credit|\buc\b|uc (?:claim|appeal|sanction|journal|payment)|dwp|mandatory reconsideration|benefits? (?:appeal|sanction|tribunal)|pip (?:appeal|refused)|esa (?:appeal|refused))\b/.test(
      t,
    )
  ) {
    return "benefits";
  }
  if (/\b(debt|bailiff|collector|owes? money|credit card|loan arrears)\b/.test(t)) {
    return "debt";
  }
  if (/\b(neighbour|neighbor|boundary|fence|noise complaint|shared drive)\b/.test(t)) {
    return "neighbour";
  }
  return "general";
}

function detectCaseAreaFromNormalised(t: string, kind: DisputeKind): CaseArea {
  // Noun "will" only: "the will", "mum's will", "copy of will". Never the verb in "mum will evict".
  if (
    /\b(probate|executor|beneficiary|intestacy|inheritance|estate dispute|caveat|letters? of administration)\b/.test(t) ||
    /\b(?:the|a|an|last|valid|invalid|new|old|contested|disputed|copy\s+of(?:\s+the|\s+a)?)\s+will\b/.test(t) ||
    /\b(?:father|mother|dad|mum|mom|parent|husband|wife|partner|brother|sister)(?:'|\u2019)s\s+will\b/.test(t) ||
    /\b(?:my|his|her|their|our)\s+will\b(?!\s+(?:be|not|never|evict|sack|dismiss|fire|take|make|get|go|come|have|do|try|kick|throw|stop|pay|give|want|need|let|call|send|serve|change|sell|move|tell|say|see|know|help|find|start|keep|put|lose|win|sue|report|charge|cut|refuse|chase|end|ask|text|ring|contact|visit|look|use)\b)/.test(
      t,
    )
  ) {
    return "wills-probate";
  }
  if (kind === "housing") return "housing";
  if (kind === "divorce") return "family";
  if (kind === "employment") return "employment";
  if (kind === "debt") return "debt";
  if (kind === "benefits") return "benefits";
  if (kind === "consumer") return "consumer";
  if (/\b(visa|asylum|immigration|home office|deport)\b/.test(t)) return "immigration";
  if (/\b(arrest|police interview|charged with|criminal)\b/.test(t)) return "crime";
  if (/\b(ehcp|school exclusion|sendist)\b/.test(t)) return "education";
  if (/\b(personal injury|medical negligence|accident at work)\b/.test(t)) return "personal-injury";
  if (kind === "neighbour") return "other";
  return "other";
}

function inferSubtype(area: CaseArea, t: string, signals: MatterSignals): string | undefined {
  if (area === "housing") {
    if (signals.evictionRisk || /\b(section\s*21|section\s*8|possession)\b/.test(t)) {
      return "eviction or possession notice";
    }
    if (/\bdeposit\b/.test(t)) return "tenancy deposit";
    if (signals.repairIssue) return "disrepair";
    return "housing dispute";
  }
  if (area === "employment") {
    if (/\b(dismiss|fired|redundan)\b/.test(t)) return "dismissal or redundancy";
    if (/\b(wages?|pay|holiday pay)\b/.test(t)) return "unpaid wages";
    return "workplace dispute";
  }
  if (area === "family") {
    if (/\b(child|children|contact|custody)\b/.test(t)) return "child arrangements";
    if (/\b(divorce|dissolution|finances?)\b/.test(t)) return "separation and finances";
    return "family dispute";
  }
  if (area === "wills-probate") return "estate dispute";
  return undefined;
}

function buildHousingUnknowns(signals: MatterSignals, t: string): string[] {
  const out: string[] = [];
  if (signals.landlordType === "unknown") {
    out.push("Whether the landlord is private, council, or a housing association");
  }
  if (signals.repairIssue && !/\b(lock|locks|secure|security)\b/.test(t)) {
    out.push("Whether the door still locks and the home is secure");
  }
  if (signals.repairIssue && !signals.reportedMentioned) {
    out.push("When the repair was first reported to the landlord");
  }
  if (!signals.vulnerabilityMentioned) {
    out.push("Whether anyone in the household is vulnerable (child, disability, health risk)");
  }
  return out;
}

function buildUnknowns(area: CaseArea, signals: MatterSignals, t: string): string[] {
  if (area === "housing") return buildHousingUnknowns(signals, t);
  if (area === "employment") {
    return ["Employment status (employee, worker, or self-employed)", "Whether ACAS Early Conciliation has started"];
  }
  if (area === "debt") {
    return ["Which debts are priority", "Whether bailiffs or court action have started"];
  }
  if (area === "benefits") {
    return ["Which benefit and decision is wrong", "Whether a mandatory reconsideration deadline is running"];
  }
  if (area === "consumer") {
    return ["How the purchase was paid (card, cash, finance)", "What the trader has already offered"];
  }
  return ["What outcome the person wants", "Which nation of the UK this is in"];
}

function buildQualifyingQuestions(area: CaseArea, signals: MatterSignals, unknowns: string[]): string[] {
  const qs: string[] = [];
  if (area === "housing") {
    if (signals.landlordType === "unknown") {
      qs.push("Is your landlord private, the council, or a housing association?");
    }
    if (signals.repairIssue) {
      qs.push("Does the door still lock, or is the home insecure right now?");
    }
  } else if (unknowns[0]) {
    qs.push(unknowns[0].endsWith("?") ? unknowns[0] : `Can you tell me: ${unknowns[0].replace(/^Whether\b/i, "whether")}?`);
  }
  return qs.slice(0, 2);
}

function detectUrgency(t: string, signals: MatterSignals): MatterUrgency {
  if (
    /\b(in danger now|immediate danger|homeless tonight|locked out tonight|sleeping rough|nowhere to sleep)\b/.test(t) ||
    (signals.securityRisk && /\b(tonight|right now|unsafe)\b/.test(t))
  ) {
    return "emergency";
  }
  if (
    signals.evictionRisk ||
    signals.possessionHearing ||
    /\b(tomorrow|this week|court hearing|bailiffs? coming|eviction date)\b/.test(t)
  ) {
    return "urgent";
  }
  return "standard";
}

function matterLabelFor(area: CaseArea, kind: DisputeKind, subtype?: string): string {
  if (area === "housing" && subtype === "disrepair") return "housing / repairs";
  if (area !== "other") return subtype ? `${area.replace(/-/g, " ")} / ${subtype}` : area.replace(/-/g, " ");
  if (kind !== "general") return kind;
  return "general";
}

/**
 * Single understanding pass over the user's story (typo-tolerant).
 * Safe to call on every turn; sticky fields should be merged by the caller when needed.
 */
export function understandMatter(story: string): MatterUnderstanding {
  const normalisedStory = normaliseUserStory(story || "");
  const t = normalisedStory.toLowerCase();

  const repairIssue =
    /\b(disrepair|damp|mould|repairs?|won't fix|broken|front door|back door|boiler|heating|leak|roof|window)\b/.test(t);
  const evictionRisk = /\b(evict|eviction|section\s*21|section\s*8|possession notice|notice to quit)\b/.test(t);
  const possessionHearing = /\b(possession hearing|court hearing|bailiff)\b/.test(t) && /\b(evict|possession|rent|landlord)\b/.test(t);
  const securityRisk =
    /\b(doesn't lock|does not lock|won't lock|wont lock|can't lock|cant lock|insecure|broken lock|no lock|forced entry)\b/.test(t) ||
    (repairIssue && /\b(front door|back door|door)\b/.test(t) && /\b(broken|won't fix|wont fix|smashed)\b/.test(t));
  const reportedMentioned =
    /\b(reported|told (?:them|him|her|the landlord)|emailed|wrote|complained|raised (?:it|a repair)|logged)\b/.test(t);
  const vulnerabilityMentioned =
    /\b(disabled|disability|pregnant|child(?:ren)?|baby|elderly|vulnerable|asthma|mental health)\b/.test(t);

  const signals: MatterSignals = {
    landlordType: detectLandlordType(t),
    evictionRisk,
    possessionHearing,
    securityRisk,
    repairIssue,
    reportedMentioned,
    vulnerabilityMentioned,
  };

  const disputeKind = detectDisputeKindFromNormalised(t);
  const caseArea = detectCaseAreaFromNormalised(t, disputeKind);
  const subtype = inferSubtype(caseArea, t, signals);
  const goal = inferGoal(caseArea, disputeKind, t);
  const unknowns = buildUnknowns(caseArea, signals, t);
  const qualifyingQuestions = buildQualifyingQuestions(caseArea, signals, unknowns);
  const urgency = detectUrgency(t, signals);

  return {
    normalisedStory,
    disputeKind,
    caseArea,
    ...(subtype ? { subtype } : {}),
    goal,
    urgency,
    unknowns,
    qualifyingQuestions,
    signals,
    matterLabel: matterLabelFor(caseArea, disputeKind, subtype),
  };
}

/** Prefer the user's outcome over a model goal that is really a next-step tip. */
export function preferOutcomeGoal(modelGoal: string | null | undefined, understood: MatterUnderstanding): string {
  const model = (modelGoal || "").trim();
  if (!model) return understood.goal;
  if (looksLikeNextStepGoal(model)) return understood.goal;
  if (/^clarify options/i.test(model) && understood.goal) return understood.goal;
  return model;
}

/** Prefer a neutral outcome headline over a "documenting requests" style title. */
export function preferOutcomeHeadline(
  modelHeadline: string | null | undefined,
  understood: MatterUnderstanding,
): string {
  const model = (modelHeadline || "").trim();
  if (!model || looksLikeNextStepGoal(model) || /\bdocument(?:ing|ation)?\b/i.test(model)) {
    if (understood.caseArea === "housing" && understood.signals.repairIssue) {
      return "Landlord has not repaired the front door";
    }
    if (understood.caseArea !== "other") {
      return `${understood.caseArea.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase())}${
        understood.subtype ? `: ${understood.subtype}` : ""
      }`;
    }
  }
  return model || understood.goal;
}

/** Deduplicate open questions that ask the same thing in different words. */
export function dedupeUnknowns(unknowns: string[], limit = 5): string[] {
  const buckets: Array<{ key: string; text: string }> = [];
  for (const raw of unknowns) {
    const text = raw.trim();
    if (!text || isUiActionText(text)) continue;
    const key = text
      .toLowerCase()
      .replace(/\b(whether|if|any|the|a|an|user|client|person|they|their)\b/g, " ")
      .replace(/\b(repair requests?|requests? made|documented|documentation|records?|proof|existing records?)\b/g, "records")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!key) continue;
    if (buckets.some((b) => b.key === key || b.key.includes(key) || key.includes(b.key))) continue;
    buckets.push({ key, text });
    if (buckets.length >= limit) break;
  }
  return buckets.map((b) => b.text);
}

/**
 * Drop services that only help in situations we have not established
 * (e.g. Housing Ombudsman without a social landlord; HLPAS without eviction risk).
 */
export function serviceFitsUnderstanding(
  service: { id?: string; name?: string; blurb?: string; url?: string },
  understood: MatterUnderstanding,
): boolean {
  const hay = `${service.id || ""} ${service.name || ""} ${service.blurb || ""} ${service.url || ""}`.toLowerCase();
  if (/housing ombudsman|housing-ombudsman/.test(hay)) {
    return understood.signals.landlordType === "social";
  }
  if (/housing loss prevention|\bhlpas\b|get-housing-loss-advice/.test(hay)) {
    return understood.signals.evictionRisk || understood.signals.possessionHearing;
  }
  if (/leasehold|lease advice|\blease\b/.test(hay) && understood.signals.repairIssue && !/leasehold|service charge|freeholder/.test(understood.normalisedStory.toLowerCase())) {
    return false;
  }
  return true;
}

export function filterServicesForUnderstanding<T extends { id?: string; name?: string; blurb?: string; url?: string }>(
  services: T[],
  understood: MatterUnderstanding,
): T[] {
  return services.filter((s) => serviceFitsUnderstanding(s, understood));
}
