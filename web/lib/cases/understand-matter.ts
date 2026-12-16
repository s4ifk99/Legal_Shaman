/**
 * One understanding step for Ask the Shaman.
 *
 * First substantive message (and later merges) should produce a single structured
 * read of the matter: kind, area, subtype, goal, urgency, unknowns, and signals
 * that change who can help. Downstream reply, sources, noted matter type, summary,
 * open questions, and Who can help should all consume this instead of guessing alone.
 *
 * Messy input: we do not keep a static typo→word list. Tokens are fuzzy-matched
 * against the triage lexicon (the same stems detectors use), and common missing
 * apostrophes in contractions are restored with a general rule.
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
  youthMentioned: boolean;
  homelessnessRisk: boolean;
  courtProcess: boolean;
};

export type MatterUnderstanding = {
  /** Normalised story used for classification (fuzzy lexicon + contractions). */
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

/**
 * Stems the triage detectors care about. This is the domain vocabulary for
 * classification, not a list of known misspellings. Messy tokens are pulled
 * toward these stems by edit distance.
 */
const TRIAGE_LEXICON: readonly string[] = [
  "landlord",
  "landlords",
  "tenant",
  "tenants",
  "tenancy",
  "tenancies",
  "eviction",
  "evictions",
  "solicitor",
  "solicitors",
  "council",
  "councils",
  "deposit",
  "deposits",
  "arrears",
  "bailiff",
  "bailiffs",
  "tribunal",
  "tribunals",
  "redundancy",
  "dismissal",
  "benefits",
  "sanction",
  "sanctions",
  "probate",
  "executor",
  "executors",
  "immigration",
  "asylum",
  "disrepair",
  "homeless",
  "homelessness",
  "mortgage",
  "mediation",
  "custody",
  "divorce",
  "neighbour",
  "neighbors",
  "neighbor",
  "neighbours",
  "warranty",
  "guarantee",
  "overtime",
  "grievance",
  "payslip",
  "wages",
  "employer",
  "employers",
  "employee",
  "housing",
  "association",
  "associations",
  "universal",
  "credit",
  "possession",
  "repossession",
  "damp",
  "mould",
  "mold",
  "boiler",
  "heating",
  "repairs",
  "repair",
  "consumer",
  "refund",
  "faulty",
  "delivery",
  "collector",
  "collectors",
  "creditor",
  "creditors",
  "bankruptcy",
  "pregnancy",
  "pregnant",
  "discrimination",
  "harassment",
];

/** Levenshtein distance with early exit when over `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;
  let prev = new Array<number>(lb + 1);
  let cur = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;
  for (let i = 1; i <= la; i += 1) {
    cur[0] = i;
    let rowMin = cur[0]!;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j]! + 1;
      const ins = cur[j - 1]! + 1;
      const sub = prev[j - 1]! + cost;
      const v = Math.min(del, ins, sub);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[lb]!;
}

function maxEditsFor(word: string): number {
  if (word.length <= 4) return 0;
  if (word.length <= 6) return 1;
  return 2;
}

/** Map a single token onto the closest triage lexicon stem when close enough. */
export function fuzzyCanoniseToken(token: string): string {
  const raw = token.trim();
  if (!raw || /^\d+$/.test(raw)) return raw;
  const lower = raw.toLowerCase();
  if (TRIAGE_LEXICON.includes(lower)) return lower;
  let best: string | null = null;
  let bestDist = Infinity;
  for (const stem of TRIAGE_LEXICON) {
    const max = Math.min(maxEditsFor(lower), maxEditsFor(stem));
    if (max <= 0) continue;
    if (Math.abs(lower.length - stem.length) > max) continue;
    const d = editDistance(lower, stem, max);
    if (d <= max && d > 0 && d < bestDist) {
      bestDist = d;
      best = stem;
    }
  }
  return best ?? raw;
}

/**
 * General English contraction repair (missing apostrophe), not legal-term typos.
 * "wont" → "won't", "dont" → "don't", "im" → "I'm".
 */
export function restoreContractions(text: string): string {
  return text
    .replace(
      /\b(can|won|don|isn|aren|wasn|weren|haven|hasn|hadn|wouldn|couldn|shouldn|didn|doesn|mustn)t\b/gi,
      (_m, stem: string) => `${stem}'t`,
    )
    .replace(/\bim\b/gi, "I'm")
    .replace(/\b(you|we|they)re\b/gi, (_m, stem: string) => `${stem}'re`)
    .replace(/\b(i|you|we|they)ve\b/gi, (_m, stem: string) =>
      stem.toLowerCase() === "i" ? "I've" : `${stem}'ve`,
    )
    .replace(/\b(i|you|we|they)ll\b/gi, (_m, stem: string) =>
      stem.toLowerCase() === "i" ? "I'll" : `${stem}'ll`,
    );
}

/** Normalise whitespace, restore contractions, fuzzy-map tokens onto triage lexicon. */
export function normaliseUserStory(story: string): string {
  let out = String(story || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return "";
  out = restoreContractions(out);
  out = out.replace(/[A-Za-z][A-Za-z']*/g, (tok) => {
    const canon = fuzzyCanoniseToken(tok);
    // Preserve simple capitalisation of the first letter when the user had it.
    if (canon === tok.toLowerCase() && /^[A-Z]/.test(tok) && canon.length > 0) {
      return canon.charAt(0).toUpperCase() + canon.slice(1);
    }
    return canon;
  });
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
  if (/\b(section\s*21|section\s*8|evict(?:ion|ed|ing)?|possession|notice to quit)\b/.test(t)) {
    return "Challenge or respond to the eviction or possession notice";
  }
  if (/\b(homeless|nowhere to (?:go|sleep)|locked out)\b/.test(t)) {
    return "Secure safe housing tonight";
  }
  if (
    /\b(disrepair|damp|mould|mold|repairs?|won't fix|broken|front door|back door|boiler|heating|leak)\b/.test(
      t,
    )
  ) {
    return "Get the landlord to carry out the repair";
  }
  return "Resolve the housing problem with the landlord";
}

/** True when the story's main employment event is being sacked / fired / made redundant. */
function employmentDismissalPrimary(t: string): boolean {
  return /\b(dismiss\w*|sacked|sack(?:ed|ing)?|fired|redundan\w*)\b/.test(t);
}

/**
 * Infer the outcome the person wants from what happened in their words.
 * Dismissal wins over a side mention of pay (e.g. sacked after asking about overtime).
 * Never return "understand options" style process goals.
 */
function inferEmploymentGoal(t: string): string {
  if (employmentDismissalPrimary(t)) {
    if (/\b(ask(?:ed)?|rais(?:ed|ing)|complain(?:ed|ing)?)\b.{0,48}\b(overtime|pay|wage|hours|holiday)\b/.test(t)) {
      return "Challenge the dismissal after asking about overtime pay";
    }
    if (/\bredundan\w*\b/.test(t)) return "Challenge the redundancy";
    return "Challenge the dismissal";
  }
  if (
    /\b(unpaid|hasn't paid|has not paid|not been paid|owes?(?:\s+me)?\s+(?:pay|wages?|holiday)|holiday pay)\b/.test(
      t,
    ) ||
    (/\b(wages?|holiday pay)\b/.test(t) && /\b(not|owe|owed|missing|late)\b/.test(t))
  ) {
    return "Recover unpaid wages or holiday pay";
  }
  if (/\b(grievance|harass|discriminat|bullied)\b/.test(t)) {
    return "Challenge the workplace treatment";
  }
  return "Resolve the workplace dispute";
}

function inferDebtGoal(t: string): string {
  if (/\bbailiff|enforcement agent\b/.test(t)) {
    return "Stop the bailiff action and get control of the debt";
  }
  if (/\bcollector|debt collect\b/.test(t)) {
    return "Stop the collection calls and get control of the debt";
  }
  return "Get control of the debt and stop collection";
}

function inferBenefitsGoal(t: string): string {
  if (/\bsanction\b/.test(t)) {
    return "Challenge the benefits sanction and restore payments";
  }
  if (/\b(refused|refusal|stopped|cut|overpayment)\b/.test(t)) {
    return "Challenge or fix the benefits decision";
  }
  return "Challenge or fix the benefits decision";
}

function inferGoal(area: CaseArea, kind: DisputeKind, t: string): string {
  const explicit = t.match(
    /\b(?:i want(?: to)?|i need(?: to)?|trying to|goal is to|so i can)\s+([^.!?]{5,90})/i,
  );
  if (explicit?.[1] && !looksLikeNextStepGoal(explicit[1])) {
    return explicit[1].trim().replace(/^to\s+/i, "");
  }
  if (area === "housing" || kind === "housing") return inferHousingGoal(t);
  if (area === "employment" || kind === "employment") return inferEmploymentGoal(t);
  if (area === "debt" || kind === "debt") return inferDebtGoal(t);
  if (area === "benefits" || kind === "benefits") return inferBenefitsGoal(t);
  if (area === "consumer" || kind === "consumer") return "Get a refund, repair, or trader response";
  if (area === "family" || kind === "divorce") return "Sort out the family or separation issue";
  if (area === "wills-probate") return "Clarify the estate and next probate steps";
  if (kind === "neighbour") return "Resolve the neighbour dispute";
  return "Clarify options and get the right help";
}

function detectLandlordType(t: string): LandlordTypeSignal {
  if (
    /\b(council|local authority|housing association|housing assoc|social landlord|almo|registered provider)\b/.test(
      t,
    )
  ) {
    return "social";
  }
  if (/\b(private landlord|private rented|assured shorthold|ast\b|letting agent)\b/.test(t)) {
    return "private";
  }
  return "unknown";
}

function detectDisputeKindFromNormalised(t: string): DisputeKind {
  if (
    /\b(divorce|dissolution|separat(?:e|ing|ion)|ex[- ]?(?:husband|wife|spouse|partner)|end(?:ing)? (?:our |the )?marriage)\b/.test(
      t,
    ) ||
    (/\bex\b/.test(t) && /\b(kids?|children|child|contact|custody)\b/.test(t))
  ) {
    return "divorce";
  }
  if (
    /\b(landlord|tenant|tenancy|deposit|evict|eviction|rent arrears|housing association|section 21|section 8|disrepair|damp|mould|mold|repairs?|homeless|council housing|front door|back door|boiler)\b/.test(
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
    /\b(probate|executor|beneficiary|intestacy|inheritance|estate dispute|caveat|letters? of administration)\b/.test(
      t,
    ) ||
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
    if (/\b(dismiss|fired|redundan|sacked)\b/.test(t)) return "dismissal or redundancy";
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

function bailiffsAlreadyMentioned(t: string): boolean {
  return /\bbailiff|enforcement agent\b/.test(t);
}

function buildUnknowns(area: CaseArea, signals: MatterSignals, t: string): string[] {
  if (area === "housing") return buildHousingUnknowns(signals, t);
  if (area === "employment") {
    const out: string[] = [];
    if (!/\b(employee|worker|self[- ]employed|zero[\s-]?hours)\b/.test(t)) {
      out.push("Whether they are an employee, a worker, or self-employed");
    }
    if (employmentDismissalPrimary(t) && !/\b(\d+\s*(?:year|yr|month|week)|length of service|worked for)\b/.test(t)) {
      out.push("How long they had worked there before the dismissal");
    }
    if (employmentDismissalPrimary(t) && !/\b(\d{1,2}[\/\-]\d{1,2}|last (?:week|month|friday|monday)|yesterday|on \d|dismissed on)\b/.test(t)) {
      out.push("The date of the dismissal");
    }
    if (!/\bacas|early conciliation\b/.test(t)) {
      out.push("Whether ACAS Early Conciliation has started");
    }
    return out;
  }
  if (area === "debt") {
    const out: string[] = [];
    // Do not re-ask what the user already said (bailiffs calling).
    if (!bailiffsAlreadyMentioned(t) && !/\bcourt (?:claim|action|judgment)|\bccj\b/.test(t)) {
      out.push("Whether bailiffs or court action have started");
    } else if (bailiffsAlreadyMentioned(t) && !/\b(visited|came round|took|warrant|enforcement)\b/.test(t)) {
      out.push("Whether bailiffs have only called so far, or have visited / taken goods");
    }
    if (!/\b(rent|council tax|gas|electric|energy|priority)\b/.test(t)) {
      out.push("Whether any priority debts (rent, council tax, energy) are also overdue");
    }
    return out;
  }
  if (area === "benefits") {
    const out: string[] = [];
    if (!/\b(universal credit|\buc\b|pip\b|esa\b|dwp)\b/.test(t) || !/\b(sanction|refused|stopped|decision|appeal)\b/.test(t)) {
      out.push("Which benefit and which decision is wrong");
    } else if (/\bsanction\b/.test(t) && !/\bmandatory reconsideration|\bmr\b|appeal\b/.test(t)) {
      out.push("Whether a mandatory reconsideration has been requested");
    }
    if (!/\b(deadline|how long|weeks?|months?|started)\b/.test(t)) {
      out.push("When the decision or sanction started and how long it lasts");
    }
    return out;
  }
  if (area === "consumer") {
    return ["How the purchase was paid (card, cash, finance)", "What the trader has already offered"];
  }
  return ["What outcome the person wants", "Which nation of the UK this is in"];
}

/**
 * Plain questions a real adviser would ask. Never "Can you tell me: <label>?".
 * Skip points the story already answered.
 */
function buildQualifyingQuestions(area: CaseArea, signals: MatterSignals, t: string): string[] {
  const qs: string[] = [];
  if (area === "housing") {
    if (signals.landlordType === "unknown") {
      qs.push("Is your landlord private, the council, or a housing association?");
    }
    if (signals.repairIssue && !/\b(lock|locks|secure|security)\b/.test(t)) {
      qs.push("Does the door still lock, or is the home insecure right now?");
    }
  } else if (area === "employment") {
    // Tribunal time limits turn on dismissal date and length of service.
    if (employmentDismissalPrimary(t)) {
      if (!/\b(\d{1,2}[\/\-]\d{1,2}|last (?:week|month|friday|monday)|yesterday|dismissed on)\b/.test(t)) {
        qs.push("What was the date of your dismissal?");
      }
      if (!/\b(\d+\s*(?:year|yr|month|week)|length of service|worked for)\b/.test(t)) {
        qs.push("How long had you worked there before you were dismissed?");
      }
    }
    if (qs.length < 2 && !/\b(employee|worker|self[- ]employed|zero[\s-]?hours)\b/.test(t)) {
      qs.push("Are you an employee, a worker, or self-employed?");
    }
    if (qs.length < 2 && !/\bacas|early conciliation\b/.test(t)) {
      qs.push("Have you started ACAS Early Conciliation yet?");
    }
  } else if (area === "debt") {
    if (bailiffsAlreadyMentioned(t)) {
      qs.push("Have the bailiffs visited, or are they only calling and writing so far?");
      if (!/\b(only debt|other debts?|just (?:the |this )?credit card)\b/.test(t)) {
        qs.push("Is this the only debt, or are there others as well?");
      }
    } else {
      qs.push("Have bailiffs or court action started yet?");
      qs.push("Are any priority bills like rent or council tax also overdue?");
    }
  } else if (area === "benefits") {
    if (/\b(universal credit|\buc\b)\b/.test(t) && /\bsanction\b/.test(t)) {
      qs.push("Have you asked for a mandatory reconsideration yet?");
      qs.push("When did the sanction start, and how long is it meant to last?");
    } else {
      qs.push("Which benefit is this about, and what decision are you challenging?");
      qs.push("Have you asked for a mandatory reconsideration yet?");
    }
  } else if (area === "consumer") {
    qs.push("How did you pay: card, cash, or finance?");
  } else {
    qs.push("What outcome are you hoping for?");
  }
  return qs.slice(0, 2);
}

function detectUrgency(t: string, signals: MatterSignals): MatterUrgency {
  if (
    /\b(in danger now|immediate danger|homeless tonight|locked out tonight|sleeping rough|nowhere to sleep)\b/.test(
      t,
    ) ||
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
 * Neutral headline built from the story's specifics (same shape as the front-door
 * "Landlord has not repaired the front door"), not a bare area label.
 */
export function inferSpecificHeadline(understood: MatterUnderstanding): string {
  const t = understood.normalisedStory.toLowerCase();
  if (understood.caseArea === "housing" && understood.signals.repairIssue) {
    if (/\bfront door\b/.test(t)) return "Landlord has not repaired the front door";
    if (/\bback door\b/.test(t)) return "Landlord has not repaired the back door";
    if (/\b(damp|mould|mold)\b/.test(t)) return "Landlord has not fixed damp or mould";
    if (/\b(boiler|heating)\b/.test(t)) return "Landlord has not fixed the heating";
    return "Landlord has not carried out the repair";
  }
  if (understood.caseArea === "housing" && understood.signals.evictionRisk) {
    return "Landlord is taking eviction or possession steps";
  }
  if (understood.caseArea === "employment") {
    if (employmentDismissalPrimary(t)) {
      if (/\b(ask(?:ed)?|rais(?:ed|ing)|complain(?:ed|ing)?)\b.{0,48}\b(overtime|pay|wage|hours|holiday)\b/.test(t)) {
        return "Dismissed after asking about overtime pay";
      }
      if (/\bredundan\w*\b/.test(t)) return "Made redundant at work";
      return "Dismissed from work";
    }
    if (/\b(unpaid|hasn't paid|has not paid|not been paid|owes?(?:\s+me)?\s+(?:pay|wages?))\b/.test(t)) {
      return "Employer has not paid wages owed";
    }
    return "Workplace dispute with the employer";
  }
  if (understood.caseArea === "debt") {
    if (bailiffsAlreadyMentioned(t) && /\bcredit card\b/.test(t)) {
      return "Bailiffs calling about a credit card debt";
    }
    if (bailiffsAlreadyMentioned(t)) return "Bailiffs are contacting about a debt";
    if (/\bcollector|debt collect\b/.test(t) && /\bcredit card\b/.test(t)) {
      return "Debt collectors chasing a credit card debt";
    }
    if (/\bcollector|debt collect\b/.test(t)) return "Debt collectors are chasing payment";
    return "Being chased about debt";
  }
  if (understood.caseArea === "benefits") {
    if (/\b(universal credit|\buc\b)\b/.test(t) && /\bsanction\b/.test(t)) {
      if (/\bmiss(?:ed|ing) appointment\b/.test(t)) {
        return "Universal Credit sanction after a missed appointment";
      }
      return "Universal Credit has been sanctioned";
    }
    if (/\bpip\b/.test(t) && /\b(refused|refusal|stopped)\b/.test(t)) {
      return "PIP decision refused or stopped";
    }
    return "Benefits decision is being challenged";
  }
  if (understood.caseArea === "consumer") {
    if (/\bbroken|faulty\b/.test(t)) return "Bought goods arrived faulty or broken";
    return "Consumer problem with a trader";
  }
  if (understood.caseArea === "family" || understood.disputeKind === "divorce") {
    if (/\b(kids?|children|contact|custody)\b/.test(t)) return "Dispute over seeing the children";
    return "Family or separation dispute";
  }
  if (understood.caseArea !== "other") {
    return `${understood.caseArea.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase())}${
      understood.subtype ? `: ${understood.subtype}` : ""
    }`;
  }
  if (understood.disputeKind !== "general") {
    return understood.disputeKind.replace(/^\w/, (c) => c.toUpperCase()) + " dispute";
  }
  return understood.goal;
}

/** Short, clean fact lines derived from the story's specifics (never raw user echo). */
export function structuredFactsFromUnderstanding(understood: MatterUnderstanding): string[] {
  const t = understood.normalisedStory.toLowerCase();
  const facts: string[] = [];
  if (understood.caseArea === "housing" && understood.signals.repairIssue) {
    let detail = "a reported repair";
    if (/\bfront door\b/.test(t)) detail = "the front door";
    else if (/\bback door\b/.test(t)) detail = "the back door";
    else if (/\b(damp|mould|mold)\b/.test(t)) detail = "damp or mould";
    else if (/\b(boiler|heating)\b/.test(t)) detail = "heating or the boiler";
    else if (/\b(roof|leak|window)\b/.test(t)) detail = "a structural repair";
    facts.push(`Landlord has not fixed ${detail}`);
  }
  if (understood.signals.landlordType === "social") {
    facts.push("Landlord appears to be a social landlord (council or housing association)");
  } else if (understood.signals.landlordType === "private") {
    facts.push("Landlord appears to be a private landlord");
  }
  if (understood.caseArea === "employment") {
    if (employmentDismissalPrimary(t)) {
      if (/\b(ask(?:ed)?|rais(?:ed|ing)|complain(?:ed|ing)?)\b.{0,48}\b(overtime|pay|wage|hours|holiday)\b/.test(t)) {
        facts.push("Dismissed after asking about overtime or pay");
      } else if (/\bredundan\w*\b/.test(t)) {
        facts.push("Made redundant at work");
      } else {
        facts.push("Dismissed from the job");
      }
    } else if (/\b(unpaid|hasn't paid|has not paid|not been paid|owes?(?:\s+me)?\s+(?:pay|wages?))\b/.test(t)) {
      facts.push("Employer has not paid wages or holiday pay owed");
    }
  }
  if (understood.caseArea === "debt") {
    if (bailiffsAlreadyMentioned(t) && /\bcredit card\b/.test(t)) {
      facts.push("Bailiffs keep calling about a credit card debt");
    } else if (bailiffsAlreadyMentioned(t)) {
      facts.push("Bailiffs are contacting about a debt");
    } else if (/\bcollector|debt collect\b/.test(t) && /\bcredit card\b/.test(t)) {
      facts.push("Debt collectors calling about a credit card debt");
    } else if (/\bcollector|debt collect\b/.test(t)) {
      facts.push("Debt collectors are calling about money owed");
    } else {
      facts.push("Being chased about debt");
    }
  }
  if (understood.caseArea === "benefits") {
    if (/\b(universal credit|\buc\b)\b/.test(t) && /\bsanction\b/.test(t)) {
      if (/\bmiss(?:ed|ing) appointment\b/.test(t)) {
        facts.push("Universal Credit sanctioned after a missed appointment");
      } else {
        facts.push("Universal Credit has been sanctioned");
      }
    } else if (/\bpip\b/.test(t)) {
      facts.push("A PIP decision is in dispute");
    } else {
      facts.push("A benefits decision is being challenged");
    }
  }
  return facts;
}

/**
 * Single understanding pass over the user's story (fuzzy lexicon + contractions).
 * Safe to call on every turn; sticky fields should be merged by the caller when needed.
 */
export function understandMatter(story: string): MatterUnderstanding {
  const normalisedStory = normaliseUserStory(story || "");
  const t = normalisedStory.toLowerCase();

  const repairIssue =
    /\b(disrepair|damp|mould|mold|repairs?|won't fix|broken|front door|back door|boiler|heating|leak|roof|window)\b/.test(
      t,
    );
  const evictionRisk = /\b(evict|eviction|section\s*21|section\s*8|possession notice|notice to quit)\b/.test(t);
  const possessionHearing =
    /\b(possession hearing|court hearing|bailiff)\b/.test(t) && /\b(evict|possession|rent|landlord)\b/.test(t);
  // Insecurity needs a lock / forced entry signal, not only "won't fix the door".
  const securityRisk =
    /\b(doesn't lock|does not lock|won't lock|can't lock|insecure|broken lock|no lock|forced entry|smashed (?:the )?door)\b/.test(
      t,
    );
  const reportedMentioned =
    /\b(reported|told (?:them|him|her|the landlord)|emailed|wrote|complained|raised (?:it|a repair)|logged)\b/.test(t);
  const vulnerabilityMentioned =
    /\b(disabled|disability|pregnant|child(?:ren)?|baby|elderly|vulnerable|asthma|mental health)\b/.test(t);
  const youthMentioned = /\b(16|17|18|19|2[0-5]\b|young(?:ster)?|youth|teen(?:ager)?)\b/.test(t);
  const homelessnessRisk =
    /\b(homeless|sofa.?surf|nowhere to (?:go|sleep)|rough.?sleep|sleeping rough|locked out|hostel)\b/.test(t);
  const courtProcess =
    /\b(court|hearing|litigant|judge|claim form|\bn1\b|possession hearing|tribunal hearing|county court|royal courts)\b/.test(
      t,
    );

  const signals: MatterSignals = {
    landlordType: detectLandlordType(t),
    evictionRisk,
    possessionHearing,
    securityRisk,
    repairIssue,
    reportedMentioned,
    vulnerabilityMentioned,
    youthMentioned,
    homelessnessRisk,
    courtProcess,
  };

  const disputeKind = detectDisputeKindFromNormalised(t);
  const caseArea = detectCaseAreaFromNormalised(t, disputeKind);
  const subtype = inferSubtype(caseArea, t, signals);
  const goal = inferGoal(caseArea, disputeKind, t);
  const unknowns = buildUnknowns(caseArea, signals, t);
  const qualifyingQuestions = buildQualifyingQuestions(caseArea, signals, t);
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

/** True when a goal is process-y ("understand options") rather than an outcome. */
function looksLikeNonOutcomeGoal(goal: string): boolean {
  if (looksLikeNextStepGoal(goal)) return true;
  if (/^(understand|clarify|explore|find out|learn|get)\s+(?:my\s+|the\s+)?options\b/i.test(goal)) return true;
  if (/\bunderstand options\b/i.test(goal)) return true;
  if (/^clarify options\b/i.test(goal)) return true;
  if (/^get (?:some )?advice\b/i.test(goal)) return true;
  return false;
}

/** Goals must not inject a merits judgement (harmful, unfair, wrongful, illegal). */
function looksLikeJudgementalGoal(goal: string): boolean {
  return /\b(harmful|unfair|wrongful|illegal|unreasonable|unlawful)\b/i.test(goal);
}

/** Prefer the user's outcome over a model goal that is really a next-step or process tip. */
export function preferOutcomeGoal(modelGoal: string | null | undefined, understood: MatterUnderstanding): string {
  const model = (modelGoal || "").trim();
  if (!model) return understood.goal;
  if (looksLikeNonOutcomeGoal(model) || looksLikeJudgementalGoal(model)) return understood.goal;
  // Model sometimes copies a weak understanding goal; prefer the current inferred outcome.
  if (!looksLikeNonOutcomeGoal(understood.goal) && /understand options/i.test(model)) {
    return understood.goal;
  }
  // Prefer the story-derived outcome when the model rewrites causation ("for raising" vs "after asking").
  if (
    !looksLikeNonOutcomeGoal(understood.goal) &&
    /\bfor raising\b/i.test(model) &&
    /\bafter asking\b/i.test(understood.goal)
  ) {
    return understood.goal;
  }
  return model;
}

function isVagueOrGenericHeadline(headline: string): boolean {
  const h = headline.trim();
  if (!h) return true;
  if (/^clarify options\b/i.test(h)) return true;
  if (/^user\b/i.test(h)) return true;
  if (/^tenant wants\b/i.test(h)) return true;
  if (looksLikeNextStepGoal(h) || /\bdocument(?:ing|ation)?\b/i.test(h)) return true;
  // Bare area / subtype labels: "Employment", "Employment: dismissal or redundancy".
  if (/^(housing|employment|debt|benefits|consumer|family|wills[-\s]?probate|general|other)\b/i.test(h)) {
    return true;
  }
  return false;
}

/** Prefer a neutral, story-specific headline over vague model titles like "Clarify options". */
export function preferOutcomeHeadline(
  modelHeadline: string | null | undefined,
  understood: MatterUnderstanding,
): string {
  const model = (modelHeadline || "").trim();
  const specific = inferSpecificHeadline(understood);
  if (!model || isVagueOrGenericHeadline(model)) return specific;
  return model;
}

/** Collapse paraphrases / question vs statement forms of the same unknown. */
function unknownDedupeTokens(text: string): Set<string> {
  const key = text
    .toLowerCase()
    .replace(/\?+$/g, "")
    .replace(
      /^(have you|has the|have the|have|has|did you|did|are you|are|is your|is|can you|can|what|when|which|whether|if)\s+/i,
      " ",
    )
    .replace(/\b(landlord type|type of landlord)\b/g, "landlordtype")
    .replace(/\b(private|council|housing association|social landlord)\b/g, "landlordtype")
    .replace(
      /\b(visited|visit|came round|called|calling|phone|letter|writing|contacted|contact|taken goods|took goods)\b/g,
      "bailiffcontact",
    )
    .replace(/\b(bailiffs?|enforcement agents?)\b/g, "bailiff")
    .replace(/\b(employment status|employee|worker|self[- ]employed)\b/g, "empstatus")
    .replace(/\b(mandatory reconsideration|reconsideration|\bmr\b)\b/g, "mr")
    .replace(/\b(asked|request(?:ed|s)?|requesting)\b/g, "ask")
    .replace(
      /\b(repair requests?|requests? made|documented|documentation|records?|proof|existing records?)\b/g,
      "records",
    )
    .replace(
      /\b(any|the|a|an|user|client|person|they|their|only|so far|or|and|have|has|by|from|for|with|about|yet|been|already)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return new Set(key.split(/\s+/).filter(Boolean));
}

function unknownTokenOverlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const union = new Set([...a, ...b]).size;
  return inter / union;
}

function isWeakUnknownLabel(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  // Short labels that only repeat a longer unknown ("Landlord type").
  if (/^landlord type$/i.test(t)) return true;
  if (/^employment status\b/i.test(t) && t.length < 40) return true;
  // Unclear fragments the model invents.
  if (/^evidence for\b/i.test(t)) return true;
  return false;
}

function preferUnknownText(a: string, b: string): string {
  const aQ = /\?$/.test(a.trim()) || /^(have|has|did|are|is|can|what|when|which)\b/i.test(a.trim());
  const bQ = /\?$/.test(b.trim()) || /^(have|has|did|are|is|can|what|when|which)\b/i.test(b.trim());
  // Prefer statement-style unknowns for the open-questions list.
  if (aQ && !bQ) return b;
  if (!aQ && bQ) return a;
  return a.length >= b.length ? a : b;
}

/** Deduplicate open questions that ask the same thing in different words. */
export function dedupeUnknowns(unknowns: string[], limit = 5): string[] {
  const buckets: Array<{ tokens: Set<string>; text: string }> = [];
  for (const raw of unknowns) {
    const text = raw.trim();
    if (!text || isUiActionText(text) || isWeakUnknownLabel(text)) continue;
    const tokens = unknownDedupeTokens(text);
    if (!tokens.size) continue;
    const hit = buckets.find((b) => {
      if (unknownTokenOverlap(b.tokens, tokens) >= 0.55) return true;
      const a = Array.from(b.tokens).join(" ");
      const c = Array.from(tokens).join(" ");
      return a.includes(c) || c.includes(a);
    });
    if (hit) {
      hit.text = preferUnknownText(hit.text, text);
      if (tokens.size > hit.tokens.size) hit.tokens = tokens;
      continue;
    }
    buckets.push({ tokens, text });
    if (buckets.length >= limit) break;
  }
  return buckets.map((b) => b.text);
}

/**
 * Drop services that only help in situations we have not established
 * (e.g. Housing Ombudsman without a social landlord; HLPAS without eviction risk;
 * Centrepoint without youth homelessness; RCJ / Advocate without court or referral need).
 * Also drops wrong-nation place portals, early-stage EAT doors, leftover search titles,
 * and GOV.UK process pages listed as if they were advisers.
 */
export function serviceFitsUnderstanding(
  service: { id?: string; name?: string; blurb?: string; url?: string },
  understood: MatterUnderstanding,
  nation?: string | null,
): boolean {
  const hay = `${service.id || ""} ${service.name || ""} ${service.blurb || ""} ${service.url || ""}`.toLowerCase();
  const story = understood.normalisedStory.toLowerCase();

  if (/housing ombudsman|housing-ombudsman/.test(hay)) {
    return understood.signals.landlordType === "social";
  }
  if (/housing loss prevention|\bhlpas\b|get-housing-loss-advice/.test(hay)) {
    return understood.signals.evictionRisk || understood.signals.possessionHearing;
  }
  if (
    /leasehold|lease advice|\blease\b/.test(hay) &&
    understood.signals.repairIssue &&
    !/leasehold|service charge|freeholder/.test(story)
  ) {
    return false;
  }
  // Youth homelessness specialists (Centrepoint and similar).
  if (/centrepoint|depaul|centrepoint\.org|young \(16-25\) homeless|young homeless/.test(hay)) {
    return understood.signals.youthMentioned && understood.signals.homelessnessRisk;
  }
  // Court-building advice desks need a live court process.
  if (/\brcj advice|support through court|royal courts of justice|rcjadvice/.test(hay)) {
    return understood.signals.courtProcess || understood.signals.possessionHearing;
  }
  // Bar / advocate pro bono units are referral-stage, not first triage for routine repairs.
  if (/weareadvocate|advocate \(bar|bar pro bono|free legal services unit|faculty of advocates/.test(hay)) {
    return (
      understood.signals.courtProcess ||
      /\b(barrister|represent(?:ation)?|pro bono barrister|advocacy)\b/i.test(story)
    );
  }
  // ELAAS is for Employment Appeal Tribunal hearings, not first-day dismissal triage.
  if (/\belaas\b|elba\.org\.uk\/elaas|employment lawyers? bar association/.test(hay)) {
    return /\b(employment appeal|eat\b|appeal tribunal)\b/.test(story);
  }
  // Bereavement / learning-disability charities are off-topic for ordinary dismissal.
  if (
    (understood.caseArea === "employment" || understood.disputeKind === "employment") &&
    /rachel'?s?\s*voice|bereave|learning disabilit|death of a person with/.test(hay) &&
    !/\b(bereave|died|learning disabilit)\b/.test(story)
  ) {
    return false;
  }
  // Leftover search / Advice Finder titles are not usable adviser doors.
  if (
    /summary for user query/i.test(hay) ||
    /turn2us\s*-\s*advice finder/i.test(service.name || "") ||
    /^exa-advicefinder-/i.test(service.id || "")
  ) {
    return false;
  }
  // GOV.UK process pages and the Legal Aid Agency are not front-line advisers.
  if (
    /gov\.uk\/(mandatory-reconsideration|appeal-benefit-decision|legal-aid)\b/.test(hay) ||
    /gov-mr|gov-appeal-benefit|fs-legal-aid-agency|legal aid agency/.test(hay)
  ) {
    return false;
  }
  // Wrong-nation local portals: "Cardiff Council" when the user is in England.
  // Use name/url only so multi-nation blurbs ("England, Wales and Scotland") do not
  // mark National Debtline / Citizens Advice as Wales-only.
  if (nation && nation !== "unknown") {
    const placeNation = placeNationFromServiceTitle(service.name || "", service.url || "");
    if (placeNation && placeNation !== nation) return false;
  }
  // Local homelessness portals when the story is a repair with no homelessness signal.
  if (
    understood.signals.repairIssue &&
    !understood.signals.homelessnessRisk &&
    /homelessness/.test(hay) &&
    !/repair|disrepair|tenant advice|shelter/.test(hay)
  ) {
    return false;
  }
  return true;
}

/**
 * Detect a UK nation from a service title/url only (not blurbs).
 * Local portals (Cardiff Council) and nation-branded doors (Shelter Cymru, mygov.scot)
 * count; coverage lists in blurbs must not.
 */
function placeNationFromServiceTitle(name: string, url: string): string | null {
  const hay = `${name} ${url}`.toLowerCase();
  if (
    /\b(cardiff|swansea|wrexham|newport|aberystwyth|carmarthen|caerphilly|rhondda|bridgend|merthyr)\b/.test(
      hay,
    ) ||
    /\b(shelter cymru|senedd|gov\.wales|cardiff\.gov|wales\.gov)\b/.test(hay) ||
    /\bcymru\b/.test(hay)
  ) {
    return "wales";
  }
  if (
    /\b(glasgow|edinburgh|aberdeen|dundee|inverness)\b/.test(hay) ||
    /\b(mygov\.scot|gov\.scot|shelter scotland|cas\.org\.uk)\b/.test(hay) ||
    (/\bscotland\b/.test(hay) && !/\bengland\b/.test(hay))
  ) {
    return "scotland";
  }
  if (
    /\b(belfast|lisburn|derry|londonderry)\b/.test(hay) ||
    /\b(nidirect|northern ireland)\b/.test(hay)
  ) {
    return "northern_ireland";
  }
  return null;
}

/** Prefer a specialist Citizens Advice door over a duplicate generic CA entry. */
function citizensAdviceSpecificity(service: { name?: string; url?: string; id?: string }): number {
  const hay = `${service.id || ""} ${service.name || ""} ${service.url || ""}`.toLowerCase();
  if (!/citizens.?advice|citizensadvice\.org|cas\.org\.uk|advicelink/.test(hay)) return -1;
  let score = 0;
  if (/housing|benefits|debt|consumer|help to claim|\/housing|\/benefits|\/debt|\/consumer/.test(hay)) score += 3;
  if (/—|-/.test(service.name || "")) score += 1;
  if (/guide-citizens-advice$|pb-citizens-advice$|^citizens-advice$/.test(service.id || "")) score -= 1;
  return score;
}

function serviceOrgFamilyKey(service: { name?: string; url?: string; id?: string }): string | null {
  const hay = `${service.id || ""} ${service.name || ""} ${service.url || ""}`.toLowerCase();
  if (/citizens.?advice|citizensadvice\.org|cas\.org\.uk/.test(hay)) return "citizens-advice";
  if (/shelter/.test(hay) && /shelter\.org|sheltercymru/.test(hay)) {
    if (/cymru|wales/.test(hay)) return "shelter-wales";
    if (/scotland/.test(hay)) return "shelter-scotland";
    return "shelter-england";
  }
  if (/law centres?/.test(hay) || /lawcentres\.org/.test(hay)) return "law-centres";
  return null;
}

/** Drop eligibility-mismatched doors, then collapse duplicate org families. */
export function filterServicesForUnderstanding<T extends { id?: string; name?: string; blurb?: string; url?: string }>(
  services: T[],
  understood: MatterUnderstanding,
  nation?: string | null,
): T[] {
  const fitted = services.filter((s) => serviceFitsUnderstanding(s, understood, nation));
  const out: T[] = [];
  const familyBest = new Map<string, { idx: number; score: number }>();
  for (const s of fitted) {
    const family = serviceOrgFamilyKey(s);
    if (!family) {
      out.push(s);
      continue;
    }
    const score =
      family === "citizens-advice" ? citizensAdviceSpecificity(s) : /—|\//.test(s.name || "") ? 2 : 1;
    const existing = familyBest.get(family);
    if (!existing) {
      familyBest.set(family, { idx: out.length, score });
      out.push(s);
    } else if (score > existing.score) {
      out[existing.idx] = s;
      familyBest.set(family, { idx: existing.idx, score });
    }
    // else: keep the stronger existing entry, skip this duplicate
  }
  return out;
}
