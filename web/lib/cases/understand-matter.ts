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
  "pip",
  "esa",
  "dla",
  "parking",
  "pcn",
  "clamp",
  "clamped",
  "visa",
  "contact",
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
  if (/\bpip\b|personal independence/.test(t) && /\b(refus|refused|rejection|0 points|zero points|scored)\b/.test(t)) {
    return "Challenge the PIP decision and restore the award";
  }
  if (/\b(refused|refusal|stopped|cut|overpayment)\b/.test(t)) {
    return "Challenge or fix the benefits decision";
  }
  return "Challenge or fix the benefits decision";
}

function inferFamilyGoal(t: string): string {
  if (/\b(kids?|children|child)\b/.test(t) && /\b(see|contact|custody|access|weekend)\b/.test(t)) {
    if (/\bthis weekend\b/.test(t)) return "See the children this weekend";
    return "Agree safe contact with the children";
  }
  if (/\b(domestic abuse|violence|afraid|safety)\b/.test(t)) {
    return "Get safe and sort out the family situation";
  }
  if (/\b(divorce|dissolution|separat)\b/.test(t) && /\b(financ|money|house|maintenance)\b/.test(t)) {
    return "Sort out finances on separation";
  }
  if (/\b(divorce|dissolution|separat)\b/.test(t)) return "Progress the separation safely";
  return "Sort out the family or separation issue";
}

function inferImmigrationGoal(t: string): string {
  if (/\b(remov(?:al|ed)|deport)\b/.test(t) && /\b(refus|refused|rejection|visa)\b/.test(t)) {
    return "Challenge the visa refusal and stop removal";
  }
  if (/\b(refus|refused|rejection)\b/.test(t) && /\bvisa\b/.test(t)) {
    return "Challenge or fix the visa refusal";
  }
  if (/\basylum\b/.test(t)) return "Get advice on the asylum claim";
  if (/\bvisa\b/.test(t)) return "Resolve the visa problem with the Home Office";
  return "Get immigration advice on the Home Office decision";
}

function inferConsumerGoal(t: string): string {
  if (/\b(parking (?:fine|charge|ticket)|pcn\b|clamped|clamp(?:ing)?)\b/.test(t)) {
    if (/\bbailiff|enforcement|clamp/.test(t)) {
      return "Stop the parking enforcement and challenge the fine";
    }
    return "Challenge the parking fine or charge";
  }
  if (/\b(broken|faulty|not working)\b/.test(t)) return "Get a refund, repair, or replacement";
  if (/\b(not delivered|missing|never arrived)\b/.test(t)) return "Get the order delivered or a refund";
  if (/\b(refund|seller|trader|ghost)\b/.test(t)) return "Get a refund or trader response";
  return "Get a refund, repair, or trader response";
}

function isParkingPenaltyStory(t: string): boolean {
  return /\b(parking (?:fine|charge|ticket)|pcn\b|private parking|clamped|clamp(?:ing)?|tow(?:ed|ing)?)\b/.test(t);
}

function isDisabilityBenefitStory(t: string): boolean {
  return (
    /\b(personal independence(?: payment)?|\bpip\b|\besa\b|\bdla\b|disability living allowance|attendance allowance)\b/.test(
      t,
    ) ||
    (/\bpoints?\b/.test(t) && /\b(pip|esa|dla|benefit|descriptors?)\b/.test(t))
  );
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
  if (area === "consumer" || kind === "consumer") return inferConsumerGoal(t);
  if (area === "family" || kind === "divorce") return inferFamilyGoal(t);
  if (area === "immigration") return inferImmigrationGoal(t);
  if (area === "wills-probate") {
    if (/\b(contest|dispute|challeng)\b/.test(t)) return "Challenge or defend the will or estate";
    if (/\bprobate\b/.test(t)) return "Get probate moving on the estate";
    return "Sort out the will or estate next steps";
  }
  if (area === "crime") return "Get criminal defence advice";
  if (area === "education") return "Challenge or fix the education decision";
  if (area === "personal-injury") return "Pursue the injury claim safely";
  if (kind === "neighbour") return "Resolve the neighbour dispute";
  // Never leave a process goal as the default.
  return "Get the right help for this problem";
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
  // Parking / PCN / clamp before debt so bailiff parking enforcement stays a penalty case.
  if (isParkingPenaltyStory(t)) {
    return "consumer";
  }
  if (/\b(refund|faulty|bought|seller|delivery|consumer|guarantee|warranty)\b/.test(t)) {
    return "consumer";
  }
  if (
    isDisabilityBenefitStory(t) ||
    /\b(universal credit|\buc\b|uc (?:claim|appeal|sanction|journal|payment)|dwp|mandatory reconsideration|benefits? (?:appeal|sanction|tribunal)|pip\b|esa\b|dla\b)\b/.test(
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
    if (/\b(kids?|child|children|contact|custody)\b/.test(t)) return "child arrangements";
    if (/\b(divorce|dissolution|finances?)\b/.test(t)) return "separation and finances";
    return "family dispute";
  }
  if (area === "benefits") {
    if (isDisabilityBenefitStory(t)) return "disability benefit decision";
    if (/\bsanction\b/.test(t)) return "benefits sanction";
    return "benefits decision";
  }
  if (area === "consumer") {
    if (isParkingPenaltyStory(t)) return "parking penalty or enforcement";
    return "consumer dispute";
  }
  if (area === "immigration") {
    if (/\b(refus|refused|rejection)\b/.test(t)) return "visa refusal";
    return "immigration decision";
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
      out.push("Whether you are an employee, a worker, or self-employed");
    }
    if (employmentDismissalPrimary(t) && !/\b(\d+\s*(?:year|yr|month|week)|length of service|worked for)\b/.test(t)) {
      out.push("How long you had worked there before the dismissal");
    }
    // Dismissal date is asked as the next qualifying question — do not also list it as an unknown.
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
    if (isDisabilityBenefitStory(t)) {
      if (!/\bmandatory reconsideration|\bmr\b|appeal\b/.test(t)) {
        out.push("Whether a mandatory reconsideration has been requested");
      }
      if (!/\b(deadline|how long|weeks?|months?|decision date|letter date)\b/.test(t)) {
        out.push("When the decision letter is dated and any appeal deadline it states");
      }
      return out;
    }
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
    if (isParkingPenaltyStory(t)) {
      const out: string[] = [];
      if (!/\b(council|local authority|private (?:company|parking|land)|tfl|traffic)\b/.test(t)) {
        out.push("Whether the parking fine is from a council or a private company");
      }
      if (/\bbailiff|clamp|enforcement/.test(t) && !/\b(notice|pcn|charge certificate|order for recovery)\b/.test(t)) {
        out.push("Whether any formal notices arrived before the clamp or bailiff visit");
      }
      return out;
    }
    return ["How the purchase was paid (card, cash, finance)", "What the trader has already offered"];
  }
  if (area === "family") {
    const out: string[] = [];
    if (/\b(kids?|children|child|contact|custody)\b/.test(t)) {
      if (!/\b(court order|child arrangements|cao\b|mediated|mediation agreement)\b/.test(t)) {
        out.push("Whether any court order or mediated agreement already covers contact");
      }
      if (!/\b(safety|domestic abuse|violence|afraid)\b/.test(t)) {
        out.push("Whether there are any safety concerns around contact");
      }
    } else if (!/\b(divorce|dissolution|finances?|house|maintenance)\b/.test(t)) {
      out.push("Whether this is mainly about children, money, or ending the relationship");
    }
    return out;
  }
  if (area === "immigration") {
    const out: string[] = [];
    // Refusal letter is asked as the next qualifying question — do not also list it as an unknown.
    if (!/\b(appeal|administrative review|reapply|fresh claim)\b/.test(t)) {
      out.push("Whether any appeal or administrative review deadline is mentioned");
    }
    if (/\b(remov(?:al|ed)|deport)\b/.test(t) && !/\b(removal directions|reporting|detention)\b/.test(t)) {
      out.push("Whether removal directions or reporting conditions are already in place");
    }
    return out;
  }
  if (area === "wills-probate") {
    return ["Whether a grant of probate has been issued", "What dispute or delay is blocking the estate"];
  }
  // Known outcome from the story: do not ask "what outcome" again.
  return [];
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
    // Unfair dismissal qualification turns on the 2-year band; ask that, not an open date.
    if (employmentDismissalPrimary(t)) {
      if (
        !/\b(within (?:the )?last 2 years|over 2 years|less than 2 years|\d+\s*(?:year|yr)s?\b|length of service|worked for)\b/.test(
          t,
        )
      ) {
        qs.push("Were you dismissed within the last 2 years?");
      }
      if (!/\b(\d+\s*(?:year|yr|month|week)|length of service|worked for)\b/.test(t) && qs.length < 2) {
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
    if (isDisabilityBenefitStory(t)) {
      qs.push("Have you asked for a mandatory reconsideration yet?");
      qs.push("What date is on the decision letter?");
    } else if (/\b(universal credit|\buc\b)\b/.test(t) && /\bsanction\b/.test(t)) {
      qs.push("Have you asked for a mandatory reconsideration yet?");
      qs.push("When did the sanction start, and how long is it meant to last?");
    } else {
      qs.push("Which benefit is this about, and what decision are you challenging?");
      qs.push("Have you asked for a mandatory reconsideration yet?");
    }
  } else if (area === "consumer") {
    if (isParkingPenaltyStory(t)) {
      qs.push("Is the parking fine from a council or a private company?");
      if (/\bbailiff|clamp|enforcement/.test(t)) {
        qs.push("Did any formal notices arrive before the clamp or bailiff visit?");
      }
    } else {
      qs.push("How did you pay: card, cash, or finance?");
      qs.push("What has the trader offered so far, if anything?");
    }
  } else if (area === "family") {
    if (/\b(kids?|children|child|contact|custody)\b/.test(t)) {
      qs.push("Is there already a court order or mediated agreement about contact?");
      if (!/\b(safety|domestic abuse|violence)\b/.test(t)) {
        qs.push("Are there any safety concerns around seeing the children?");
      }
    } else {
      qs.push("Is this mainly about ending the relationship, money, or the children?");
    }
  } else if (area === "immigration") {
    qs.push("Have you received a written refusal with reasons?");
    if (/\b(remov(?:al|ed)|deport)\b/.test(t)) {
      qs.push("Have you been given removal directions or reporting conditions?");
    } else {
      qs.push("Does the letter mention an appeal or administrative review deadline?");
    }
  } else if (area === "wills-probate") {
    qs.push("Has a grant of probate been issued yet?");
  } else if (kindNeedsOutcomeQuestion(area)) {
    qs.push("What outcome are you hoping for?");
  }
  return qs.slice(0, 2);
}

/** Only ask a bare outcome question when the story has not already stated one. */
function kindNeedsOutcomeQuestion(area: CaseArea): boolean {
  return area === "other" || area === "crime" || area === "education" || area === "personal-injury";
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
    if (/\bpip\b|personal independence/.test(t) && /\b(refus|refused|rejection|0 points|zero points|scored)\b/.test(t)) {
      if (/\b0 points|zero points|scored 0\b/.test(t)) return "PIP refused with 0 points";
      return "PIP decision refused or stopped";
    }
    return "Benefits decision is being challenged";
  }
  if (understood.caseArea === "consumer") {
    if (isParkingPenaltyStory(t)) {
      if (/\bclamp/.test(t)) return "Car clamped over a parking fine";
      return "Parking fine or charge being enforced";
    }
    if (/\bbroken|faulty\b/.test(t)) return "Bought goods arrived faulty or broken";
    return "Consumer problem with a trader";
  }
  if (understood.caseArea === "family" || understood.disputeKind === "divorce") {
    if (/\b(kids?|children|child)\b/.test(t) && /\b(see|contact|custody|access|weekend)\b/.test(t)) {
      if (/\bthis weekend\b/.test(t)) return "Ex-partner blocking child contact this weekend";
      return "Dispute over seeing the children";
    }
    return "Family or separation dispute";
  }
  if (understood.caseArea === "immigration") {
    if (/\bvisa\b/.test(t) && /\b(refus|refused|rejection)\b/.test(t)) {
      return "Home Office refused a visa renewal";
    }
    if (/\basylum\b/.test(t)) return "Asylum claim needs advice";
    return "Home Office immigration decision problem";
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
    } else if (/\bpip\b|personal independence/.test(t)) {
      if (/\b0 points|zero points|scored 0\b/.test(t)) {
        facts.push("PIP refused with a score of 0 points");
      } else if (/\b(refus|refused|rejection)\b/.test(t)) {
        facts.push("PIP claim was refused");
      } else {
        facts.push("A PIP decision is in dispute");
      }
    } else {
      facts.push("A benefits decision is being challenged");
    }
  }
  if (understood.caseArea === "consumer" && isParkingPenaltyStory(t)) {
    if (/\bclamp/.test(t) && /\b(never got|didn't get|did not get|not received)\b/.test(t)) {
      facts.push("Car clamped over a parking fine that was never received");
    } else if (/\bclamp/.test(t)) {
      facts.push("Car clamped over a parking fine");
    } else {
      facts.push("Parking fine or charge is being chased");
    }
  }
  if (understood.caseArea === "family" || understood.disputeKind === "divorce") {
    if (/\b(kids?|children|child)\b/.test(t) && /\b(see|contact|custody|access|weekend|wont let|won't let|not allow)\b/.test(t)) {
      if (/\bthis weekend\b/.test(t)) {
        facts.push("Ex-partner is not allowing contact with the children this weekend");
      } else {
        facts.push("Ex-partner is blocking contact with the children");
      }
    }
  }
  if (understood.caseArea === "immigration") {
    if (/\bvisa\b/.test(t) && /\b(refus|refused|rejection)\b/.test(t)) {
      facts.push("Home Office refused a visa renewal");
    }
    if (/\b(remov(?:al|ed)|deport|scared of removal)\b/.test(t)) {
      facts.push("Worried about removal after the refusal");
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

/**
 * Wiki / source search string for the SPECIFIC problem, not only the broad area.
 * Prefer problem phrases the wiki indexes on (unfair dismissal, child arrangements,
 * PIP challenge, parking fine, visa refusal) so retrieval surfaces keepable pages.
 */
export function retrievalQueryForUnderstanding(understood: MatterUnderstanding): string {
  const t = understood.normalisedStory.toLowerCase();
  const parts: string[] = [];

  if (understood.caseArea === "employment" && employmentDismissalPrimary(t)) {
    parts.push("unfair dismissal", "challenge your dismissal", "after you've been dismissed");
    if (/\b(ask(?:ed)?|rais(?:ed|ing)|complain)\b.{0,48}\b(overtime|pay|wage)\b/.test(t)) {
      parts.push("dismissed after raising a pay concern");
    }
  } else if (
    (understood.caseArea === "family" || understood.disputeKind === "divorce") &&
    /\b(kids?|children|child|contact|custody)\b/.test(t)
  ) {
    parts.push("child arrangements", "child contact", "how to sort out child arrangements");
  } else if (understood.caseArea === "benefits" && isDisabilityBenefitStory(t)) {
    parts.push("how to challenge a PIP decision", "PIP mandatory reconsideration", "PIP appeal", "PIP points");
  } else if (understood.caseArea === "benefits" && /\bsanction\b/.test(t)) {
    parts.push("What to do if you get a Universal Credit sanction", "Universal Credit sanction");
  } else if (understood.caseArea === "consumer" && isParkingPenaltyStory(t)) {
    parts.push("Parking fine England first steps", "parking charge", "car was clamped");
  } else if (understood.caseArea === "immigration") {
    parts.push("Visa refusals and appeals", "visa refusal", "Home Office refusal");
  } else if (understood.caseArea === "housing" && understood.signals.repairIssue) {
    parts.push("Getting your landlord to do repairs", "landlord repairs");
  } else if (understood.caseArea === "debt") {
    parts.push("bailiffs", "negotiating your debt with bailiffs");
  }

  if (understood.subtype) parts.push(understood.subtype);
  parts.push(understood.goal);
  parts.push(understood.matterLabel);

  // Light story words without side-issue noise that hijacks retrieval (overtime, jury, divorce).
  const storyBits = understood.normalisedStory
    .replace(/\b(overtime|jury service|holiday pay|for employers)\b/gi, " ")
    .replace(/\b(divorce|separation|financ(?:e|es|ial)?)\b/gi, " ")
    .slice(0, 120);
  parts.push(storyBits);

  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
}

/** True when a goal is process-y ("understand options") rather than an outcome. */
function looksLikeNonOutcomeGoal(goal: string): boolean {
  if (looksLikeNextStepGoal(goal)) return true;
  if (/^(understand|clarify|explore|find out|learn|get)\s+(?:my\s+|the\s+)?options\b/i.test(goal)) return true;
  if (/\bunderstand options\b/i.test(goal)) return true;
  if (/^clarify options\b/i.test(goal)) return true;
  if (/^get (?:some )?advice\b/i.test(goal)) return true;
  if (/^get the right help\b/i.test(goal)) return true;
  if (/^what outcome are you hoping for\b/i.test(goal)) return true;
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
      /\b(refusal letter|written refusal|decision letter|letter with reasons|refusal with reasons)\b/g,
      "refusalletter",
    )
    .replace(
      /\b(visited|visit|came round|called|calling|phone|writing|contacted|contact|taken goods|took goods)\b/g,
      "bailiffcontact",
    )
    .replace(/\b(bailiffs?|enforcement agents?)\b/g, "bailiff")
    .replace(/\b(employment status|employee|worker|self[- ]employed)\b/g, "empstatus")
    .replace(
      /\b(length of (?:employment|service)|how long (?:you |they )?(?:had |have )?worked|worked there before|before (?:the )?dismissal)\b/g,
      "emplength",
    )
    .replace(/\b(dismissed|dismissal|sacked|fired|were you dismissed|date of (?:the )?dismissal)\b/g, "dismiss")
    .replace(/\b(date of|exact date|exactly|when|were you)\b/g, "when")
    .replace(
      /\b(court order|mediated agreement|mediation agreement|contact arrangements?|arrangements? or agreements?|agreements? about contact|child arrangements?)\b/g,
      "contactorder",
    )
    .replace(/\b(still locks|locks?|lock|secure|security|security risk|insecure)\b/g, "doorsecure")
    .replace(/\b(mandatory reconsideration|reconsideration|\bmr\b)\b/g, "mr")
    .replace(/\b(asked|request(?:ed|s)?|requesting|received|arrived)\b/g, "ask")
    .replace(
      /\b(formal notices?|parking fine notice|parking notice|charge certificate|notice before (?:the )?(?:clamp|bailiff)|proof of .{0,24}notice|before the clamp or bailiff visit|clamp or bailiff)\b/g,
      "parkingnotice",
    )
    .replace(
      /\b(repair requests?|requests? made|documented|documentation|records?|proof|existing records?)\b/g,
      "records",
    )
    .replace(
      /\b(any|the|a|an|user|client|person|they|their|them|you|your|only|so far|or|and|have|has|had|by|from|for|with|about|yet|been|already|there|already|exist|exists|covering|covers|around|home|risk)\b/g,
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

/** Strip "user" / "the user's" framing anywhere in an unknown label. */
export function stripUserFramingFromText(text: string): string {
  let out = text.trim();
  out = out.replace(/\bthe user's\b/gi, "the");
  out = out.replace(/\buser's\b/gi, "");
  out = out.replace(/\bthe user\b/gi, "they");
  out = out.replace(/\buser\b/gi, "");
  out = out.replace(/\s{2,}/g, " ").trim();
  if (out && /^[a-z]/.test(out)) out = out.charAt(0).toUpperCase() + out.slice(1);
  return out;
}

/** Deduplicate open questions that ask the same thing in different words. */
export function dedupeUnknowns(unknowns: string[], limit = 5): string[] {
  const buckets: Array<{ tokens: Set<string>; text: string }> = [];
  for (const raw of unknowns) {
    const text = stripUserFramingFromText(raw);
    if (!text || isUiActionText(text) || isWeakUnknownLabel(text)) continue;
    // Generic "what outcome" unknowns when the story already has a concrete goal.
    if (/^what outcome\b/i.test(text)) continue;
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
 * Drop unknowns that only restate the next question (statement vs question form).
 */
export function filterUnknownsAgainstNextQuestion(
  unknowns: string[],
  nextQuestion: string | null | undefined,
): string[] {
  const q = (nextQuestion || "").trim();
  if (!q) return unknowns;
  const qTokens = unknownDedupeTokens(q);
  if (!qTokens.size) return unknowns;
  return unknowns.filter((u) => {
    const uTokens = unknownDedupeTokens(u);
    if (!uTokens.size) return true;
    // Same topic in different grammar (statement vs question) often shares one key stem.
    if (unknownTokenOverlap(uTokens, qTokens) >= 0.45) return false;
    const a = Array.from(uTokens).join(" ");
    const b = Array.from(qTokens).join(" ");
    if (a.includes(b) || b.includes(a)) return false;
    return true;
  });
}

/** True when a directory hit is a leftover search title, not a real door. */
function looksLikeLeftoverSearchTitle(service: { id?: string; name?: string }): boolean {
  const name = (service.name || "").toLowerCase();
  const id = (service.id || "").toLowerCase();
  if (/summary for user query/.test(name)) return true;
  if (/advice finder\s*-/.test(name) && /summary|user query/.test(name)) return true;
  if (/^exa-advicefinder-/.test(id)) return true;
  return false;
}

/**
 * Government information / process pages are not front-line advisers.
 * Keep gateways that take advice calls (Civil Legal Advice style).
 * Rule: official gov domain without a helpline / advice-line signal.
 */
function looksLikeGovInfoPageNotAdviser(hay: string): boolean {
  const isGov =
    /\.gov\.uk\b/.test(hay) ||
    /\bgov\.uk\b/.test(hay) ||
    /\bmygov\.scot\b/.test(hay) ||
    /\bnidirect\b/.test(hay);
  if (!isGov) return false;
  // Advice gateway / helpline on a gov domain.
  if (
    /\b(civil legal advice|\bcla\b|helpline|advice line|adviceline|phone|call us|0345\s*345\s*4345|0800)\b/.test(
      hay,
    )
  ) {
    return false;
  }
  // Business-support / process guides are information, not advisers.
  if (/\b(for your business|business support|help .* business|sorting out separation|separation[- ]divorce)\b/.test(hay)) {
    return true;
  }
  // Remaining gov titles without a phone/helpline read as information pages.
  return true;
}

/**
 * Regulators, enforcement bodies, and court services are not first-door advisers
 * unless the story already shows that stage or remit. Match on ROLE wording.
 */
function looksLikeRegulatorEnforcementOrCourtBody(hay: string, story: string, signals: MatterSignals): boolean {
  // Court welfare / advisory services that report to family courts.
  if (
    /\b(court advisory|family court advisory|children and family court|advisory and support service to (?:the )?court)\b/.test(
      hay,
    )
  ) {
    return !(signals.courtProcess || /\b(court order|family court)\b/.test(story));
  }
  // Labour-market enforcement / licensing authorities (not workplace dismissal advisers).
  if (
    /\b(labour (?:market )?enforcement|labour abuse authority|gangmasters(?: and labour abuse)?|enforcement body|licensing authority for (?:labour|workers?))\b/.test(
      hay,
    )
  ) {
    return !/\b(traffick|modern slavery|gangmaster|labour abuse|exploited workers?)\b/.test(story);
  }
  // Appeal-tribunal hearing desks (representation at that stage only).
  if (/\b(employment appeal|appeal tribunal (?:hearing )?desk|employment lawyers? bar association)\b/.test(hay)) {
    return !/\b(employment appeal|eat\b|appeal tribunal)\b/.test(story);
  }
  // In-court volunteer support schemes.
  if (/\b(support through court|royal courts of justice advice|court desk advice)\b/.test(hay)) {
    return !(signals.courtProcess || signals.possessionHearing);
  }
  // Housing ombudsman: social landlord complaints stage.
  if (/\bhousing ombudsman\b/.test(hay)) {
    return signals.landlordType !== "social";
  }
  // Financial ombudsman: bank/insurer final-response stage.
  if (/\bfinancial ombudsman\b/.test(hay)) {
    return !/\b(bank|insur|finance|loan|credit card|final response)\b/.test(story);
  }
  return false;
}

/**
 * Service aimed at a different group than the person in the story.
 * Match on AUDIENCE / REMIT wording, not organisation brand names.
 */
function looksLikeWrongAudienceGroup(hay: string, story: string, understood: MatterUnderstanding): boolean {
  const youthOnly =
    /\b(young people|children and young|under[- ]?18|youth (?:immigration|advice|law)|for children|for young people)\b/.test(
      hay,
    ) && !/\b(family|parent|child contact|child arrangements|parenting)\b/.test(hay);
  // Youth-only doors do not fit adult stories in any area.
  if (youthOnly && !understood.signals.youthMentioned && !/\b(child|children|minor|under.?18|teen)\b/.test(story)) {
    return true;
  }
  if (/\b(ukraine schemes?|homes for ukraine|ukraine visa)\b/.test(hay) && !/\bukraine\b/.test(story)) return true;
  if (/\b(adoption|intercountry adoption)\b/.test(hay) && !/\badoption\b/.test(story)) return true;
  if (
    /\b(whistleblow|public interest disclosure)\b/.test(hay) &&
    !/\b(whistleblow|public interest|disclos)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(bereave|learning disabilit|death of a person with)\b/.test(hay) &&
    !/\b(bereave|died|learning disabilit|death)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(insolvency|liquidation|company rescue|company voluntary arrangement)\b/.test(hay) &&
    !/\b(insolven|liquidat|cva\b|company debt)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(for your business|business support|help .* business|business advice)\b/.test(hay) &&
    !/\b(business|company|ltd|limited|sole trader)\b/.test(story)
  ) {
    return true;
  }
  // Clinical / medical negligence / medical accident specialists are the wrong remits
  // for benefits, debt, parking, or immigration.
  if (
    /\b(clinical negligence|medical negligence|medical accidents?|patient safety)\b/.test(hay) &&
    (understood.caseArea === "benefits" ||
      understood.caseArea === "debt" ||
      understood.caseArea === "consumer" ||
      understood.caseArea === "immigration") &&
    !/\b(clinical negligence|medical negligence|medical accident|misdiagnos|hospital)\b/.test(story)
  ) {
    return true;
  }
  // Youth homelessness specialists need youth + homelessness signals.
  if (/\b(young \(16-25\) homeless|young homeless|youth homelessness|16-25.*homeless)\b/.test(hay)) {
    return !(understood.signals.youthMentioned && understood.signals.homelessnessRisk);
  }
  // Limited-audience eligibility in the service text (or "Who it's for:" blurb).
  // Mothers-only / fathers-only / veterans-only doors drop when the story does not establish that audience.
  if (
    /\bmothers?\b/.test(hay) &&
    !/\bfathers?\b/.test(hay) &&
    !/\bparents?\b/.test(hay) &&
    /who it'?s for|living apart from (?:their|her) children|mothers living apart/i.test(hay) &&
    !/\b(mother|mum|mom|i am a (?:woman|mum|mom)|as a mother)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\bfathers?\b/.test(hay) &&
    !/\bmothers?\b/.test(hay) &&
    !/\bparents?\b/.test(hay) &&
    /who it'?s for|fathers? (?:living )?apart|for fathers\b/i.test(hay) &&
    !/\b(father|dad|i am a (?:man|dad|father)|as a father)\b/.test(story)
  ) {
    return true;
  }
  // Narrow remits described in blurb/eligibility: require the story to establish that niche.
  if (/\b(sports? persons?|sport tribunals?|athletes?)\b/.test(hay) && !/\b(sport|athlete|football|rugby|cricket)\b/.test(story)) {
    return true;
  }
  if (
    /\b(deaf(?:ness|ened)?|childhood deafness|hearing (?:loss|impair))\b/.test(hay) &&
    !/\b(deaf|hearing (?:loss|impair)|hard of hearing)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(dementia|alzheimer)\b/.test(hay) &&
    !/\b(dementia|alzheimer|memory (?:loss|problem))\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(armed forces community|members of the armed forces|veterans?)\b/.test(hay) &&
    !/\b(veteran|armed forces|army|navy|raf|military|legion)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(modern slavery|human trafficking|traffick(?:ing|ed))\b/.test(hay) &&
    !/\b(slavery|traffick|exploit(?:ed|ation)|forced labour)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(no recourse to public funds|nrpf)\b/.test(hay) &&
    !/\b(no recourse|nrpf|public funds|destitut)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(town planning|planning advice|planning permission|volunteer planners)\b/.test(hay) &&
    !/\b(planning|permission|extension|development|building control)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(child abduction|abduct(?:ed|ion)|international child|hague convention)\b/.test(hay) &&
    !/\b(abduct|kidnap|taken abroad|overseas|hague)\b/.test(story)
  ) {
    return true;
  }
  if (
    understood.signals.repairIssue &&
    !understood.signals.homelessnessRisk &&
    !/\b(homeless|rough sleep|nowhere to (?:go|stay)|sofa surf)\b/.test(story) &&
    /\b(rough sleep(?:ing|er)|streetlink|night shelter)\b/.test(hay) &&
    !/\b(repair|disrepair|tenant advice|landlord|housing advice)\b/.test(hay)
  ) {
    return true;
  }
  if (
    /\b(child (?:abuse|protection|sexual)|safeguarding children|stop it now)\b/.test(hay) &&
    !/\b(abuse|safeguard|hurt (?:my|the) (?:child|kid)|sexual|groom)\b/.test(story)
  ) {
    return true;
  }
  if (/\b(blind(?:ness)?|visually impair)\b/.test(hay) && !/\b(blind|visually impair|sight loss)\b/.test(story)) {
    return true;
  }
  if (
    /\b(lgbtq?|lesbian|gay|bisexual|trans(?:gender)?)\b/.test(hay) &&
    !/\b(lgbtq?|lesbian|gay|bisexual|trans(?:gender)?)\b/.test(story)
  ) {
    return true;
  }
  if (/\b(torture)\b/.test(hay) && !/\b(torture|persecut)\b/.test(story)) return true;
  if (/\b(gambling)\b/.test(hay) && !/\b(gambl|betting)\b/.test(story)) return true;
  if (
    /\b(sexual health|sti\b|contraception|genitourinary)\b/.test(hay) &&
    !/\b(sexual health|sti\b|contraception|sexually transmitted)\b/.test(story)
  ) {
    return true;
  }
  if (
    /\b(child death|death of a child|homicide|murdered)\b/.test(hay) &&
    !/\b(child (?:died|death)|murder|homicide|killed)\b/.test(story)
  ) {
    return true;
  }
  // Advice-line for advisers only is the wrong door for a member of the public.
  if (
    /\b(for advisers|advisers in not-for-profit|advice line is for advisers)\b/.test(hay) &&
    !/\b(i am an adviser|as an adviser|for my client)\b/.test(story)
  ) {
    return true;
  }
  // Pensions remits are wrong for ordinary consumer credit or bailiff debt.
  if (
    (understood.caseArea === "debt" || understood.disputeKind === "debt") &&
    /\b(pension|occupational pension|pension scheme)\b/.test(hay) &&
    !/\b(debt advice|bailiff|creditor|arrears|money advice|budgeting)\b/.test(hay) &&
    !/\b(pension)\b/.test(story)
  ) {
    return true;
  }
  // Financial-regulator complaint routes need a product/firm complaint, not just bailiff chase.
  if (
    (understood.caseArea === "debt" || understood.disputeKind === "debt") &&
    /\b(financial conduct|financial regulators?|complain about a financial product)\b/.test(hay) &&
    !/\b(mis-?sold|ppi|bank (?:account|charge)|financial product|complaint about (?:my )?(?:bank|lender))\b/.test(story) &&
    /\b(bailiff|enforcement|credit card|cant sleep|can't sleep)\b/.test(story)
  ) {
    return true;
  }
  // Disability-condition specialists need a disability / PIP cue when the matter is a UC sanction.
  if (
    understood.caseArea === "benefits" &&
    /sanction/i.test(understood.subtype || story) &&
    /\b(disabilit(?:y|ies)|disabled people|dementia|deaf(?:ness)?|hearing link)\b/.test(hay) &&
    !/\b(disab|pip\b|dla\b|personal independence|sick|ill(?:ness)?|health condition|limited capability)\b/.test(story)
  ) {
    return true;
  }
  // Help-to-claim / new-claim remits are the wrong door for sanctions or PIP refusals.
  if (
    understood.caseArea === "benefits" &&
    /\b(help to claim|applying for universal credit|new (?:universal credit )?claim|making a (?:new )?claim for universal credit)\b/.test(
      hay,
    ) &&
    /\b(sanction|refused|scored|mandatory reconsideration|appeal a benefit|pip decision|0 points)\b/.test(
      `${understood.subtype || ""} ${story}`,
    ) &&
    !/\b(new claim|apply(?:ing)? for (?:universal credit|uc)|first claim|help to claim)\b/.test(story)
  ) {
    return true;
  }
  return false;
}

/**
 * Role check: umbrella / directory that finds teaching clinics, or a funding-information
 * guide about how to pay a lawyer. Neither is a service that helps with the user's problem.
 * Match on role wording in the blurb/name, not organisation brands.
 */
function looksLikeIndirectSignpostNotCaseHelp(hay: string): boolean {
  const clinicDirectory =
    (/\b(umbrella body|directory|finder|network)\b/.test(hay) &&
      /\b(university law clinics?|law clinics?|student clinics?)\b/.test(hay)) ||
    /\b(find a (?:local )?(?:law )?clinic near you|use it to find a clinic)\b/.test(hay);
  const fundingGuide =
    /\b(guide|ways of|how to pay)\b/.test(hay) &&
    /\b(paying for legal|legal costs|cost of (?:a )?lawyer|funding (?:a |your )?case)\b/.test(hay) &&
    !/\b(helpline|advice line|casework|representation)\b/.test(hay);
  return clinicDirectory || fundingGuide;
}

/**
 * Drop services that only help in situations we have not established, or that are
 * the wrong kind of door (gov info page, regulator, wrong audience, wrong nation).
 * Rules are based on what the service is, not a hard-coded list of org names.
 */
export function serviceFitsUnderstanding(
  service: {
    id?: string;
    name?: string;
    blurb?: string;
    url?: string;
    nations?: readonly string[];
  },
  understood: MatterUnderstanding,
  nation?: string | null,
): boolean {
  const hay = `${service.id || ""} ${service.name || ""} ${service.blurb || ""} ${service.url || ""}`.toLowerCase();
  const story = understood.normalisedStory.toLowerCase();

  if (looksLikeLeftoverSearchTitle(service)) return false;
  if (looksLikeGovInfoPageNotAdviser(hay)) return false;
  if (looksLikeRegulatorEnforcementOrCourtBody(hay, story, understood.signals)) return false;
  if (looksLikeWrongAudienceGroup(hay, story, understood)) return false;
  if (looksLikeIndirectSignpostNotCaseHelp(hay)) return false;

  // Eviction-prevention schemes only when eviction / possession is live.
  if (/\b(housing loss prevention|possession prevention|eviction prevention)\b/.test(hay)) {
    return understood.signals.evictionRisk || understood.signals.possessionHearing;
  }
  if (
    /\b(leasehold|lease advice)\b/.test(hay) &&
    understood.signals.repairIssue &&
    !/\b(leasehold|service charge|freeholder)\b/.test(story)
  ) {
    return false;
  }
  // Bar / advocate pro bono units are referral-stage, not first triage for routine matters.
  if (/\b(bar pro bono|free legal services unit|faculty of advocates|advocate \(bar)\b/.test(hay)) {
    return (
      understood.signals.courtProcess ||
      /\b(barrister|represent(?:ation)?|pro bono barrister|advocacy)\b/i.test(story)
    );
  }
  // Structured nation coverage only: trust the directory `nations` field.
  if (nation && nation !== "unknown" && Array.isArray(service.nations) && service.nations.length > 0) {
    if (!service.nations.includes(nation)) return false;
  }
  // Local homelessness portals when the story is a repair with no homelessness signal.
  if (
    understood.signals.repairIssue &&
    !understood.signals.homelessnessRisk &&
    /\bhomelessness\b/.test(hay) &&
    !/\b(repair|disrepair|tenant advice|shelter)\b/.test(hay)
  ) {
    return false;
  }
  // Family child-contact: divorce/finance titled doors are a weak fit even if the
  // blurb mentions children in passing. Prefer mediation / parenting / contact doors.
  if (
    (understood.caseArea === "family" || understood.disputeKind === "divorce") &&
    /\b(kids?|children|child|contact|custody)\b/.test(story)
  ) {
    const titleUrl = `${service.name || ""} ${service.url || ""}`.toLowerCase();
    if (
      /\b(divorce|separation|financ)\b/.test(titleUrl) &&
      !/\b(child|children|contact|custody|parenting|arrangements|mediation)\b/.test(titleUrl)
    ) {
      return false;
    }
  }
  // Topic mismatch: specialist remit that never mentions the story's topic.
  if (understood.caseArea === "immigration") {
    if (
      /\b(insolvency|company rescue|clinical negligence|medical negligence)\b/.test(hay) &&
      !/\b(immigration|asylum|visa|refugee|home office|migrant)\b/.test(hay)
    ) {
      return false;
    }
  }
  if (understood.caseArea === "consumer" && isParkingPenaltyStory(story)) {
    if (
      /\b(young people|children and young|for children|adoption|ukraine)\b/.test(hay) &&
      !/\b(parking|consumer|debt|bailiff|motoring)\b/.test(hay)
    ) {
      return false;
    }
  }
  return true;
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
