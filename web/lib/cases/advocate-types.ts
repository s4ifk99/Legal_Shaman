/**
 * Advocate mode: conversational agent that extracts and remembers structured case facts,
 * routes to free advice / mediators / solicitors, and builds a neutral handoff summary.
 */

export type CaseArea =
  | "family"
  | "housing"
  | "employment"
  | "consumer"
  | "debt"
  | "wills-probate"
  | "immigration"
  | "crime"
  | "benefits"
  | "education"
  | "personal-injury"
  | "other";

export type HelpUrgency = "emergency" | "urgent" | "standard";

export type SuggestedHelpDoor =
  | "free-advice"
  | "mediator"
  | "solicitor"
  | "legal-aid";

export type HelpRouting = {
  /** Always true when needsSolicitor is true. */
  needsFreeAdvice: boolean;
  needsMediator: boolean;
  needsSolicitor: boolean;
  /** True when legal aid scope likely applies (e.g. housing eviction, family with DA, immigration). */
  legalAidOnly?: boolean;
  /** True when a family mediation MIAM note should be shown. */
  miamApplies?: boolean;
  urgency: HelpUrgency;
  /** Short user-facing reasons, e.g. "There is a dispute with a family member over an estate". */
  reasons: string[];
};

export type CaseCategory = {
  area: CaseArea;
  subtype?: string;
  nation?: string;
};

export type CaseSummaryParty = {
  role: string;
  relationship?: string;
};

export type CaseSummaryTimelineEvent = {
  date?: string;
  event: string;
};

export type CaseSummary = {
  headline: string;
  category: CaseCategory;
  parties: CaseSummaryParty[];
  /** Only what the user said; no inference presented as fact. */
  keyFacts: string[];
  timeline: CaseSummaryTimelineEvent[];
  documents: {
    have: string[];
    missing: string[];
  };
  /** What still needs to be established. */
  unknowns: string[];
  /** In the user's own words. */
  userGoal: string;
  urgency: HelpUrgency;
  deadlines: string[];
  stepsAlreadyTaken: string[];
  suggestedHelp: SuggestedHelpDoor[];
};

export type CaseFacts = {
  amounts?: string[];
  dates?: string[];
  parties?: string[];
  tenancyType?: string;
  employmentType?: string;
  documentsHeld?: string[];
  deadlines?: string[];
  goal?: string;
  stage?: string;
  missing?: string[];
  location?: string;
  matterType?: string;
  stepsAlreadyTaken?: string[];
  /** Count of consecutive vague/unclear user turns for escalation tracking. */
  vagueTurns?: number;
  /** True once vague-answer escalation has fired and summary handoff is produced. */
  escalatedToSummary?: boolean;
};

export type AdvocateTurnRequest = {
  userMessage: string;
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>;
  currentFacts: CaseFacts;
  matterType?: string | null;
  /** The user's UK nation, when known (stored on the case). Falls back to location / the story. */
  nation?: import("@/lib/cases/nation").Nation | null;
  /** Number of user turns so far (1-indexed including current turn). */
  turnCount?: number;
  /** True when a checklist has already been shown to the user. */
  hasChecklist?: boolean;
  /** Prior vague-shaping count from client state. */
  vagueTurns?: number;
  /** Prior case summary to merge into on subsequent turns. */
  priorSummary?: CaseSummary | null;
  /** Full accumulated user story across all turns (not truncated by the 10-message chat window). */
  fullStory?: string;
  /** Prior turn's helpRouting so routing flags stay sticky unless the user changes topic. */
  priorRouting?: HelpRouting | null;
  /** True once any assistant turn has asked for a town, postcode or nation (whole chat, not just the 10-message window). */
  locationAsked?: boolean;
  /** Server chat to append this turn to (created on first turn when absent). */
  chatId?: string | null;
  /** Linked consumer case id, when the client has one. */
  caseId?: string | null;
};

export type AdvocateSource = {
  title: string;
  url: string;
};

export type AdvocateTurnResponse = {
  reply: string;
  /** Server chat id this turn was stored under (null when storage failed). */
  chatId?: string | null;
  updatedFacts: CaseFacts;
  nextQuestion?: string;
  /** Up to 3 short preemptive answer chips for the user to click in one tap. */
  quickReplies?: string[];
  /** 3-4 short practical checklist items grounded in guidance. */
  checklist?: string[];
  /** Structured routing for free advice, mediator, and solicitor matching. */
  helpRouting: HelpRouting;
  /** Categorised, neutral third-person handoff summary. */
  caseSummary?: CaseSummary;
  /** True when vague-answer escalation fired on this turn. */
  escalatedToSummary?: boolean;
  /** True when a plan/checklist/services card should be displayed (false for small talk). */
  showPlan: boolean;
  confidence: "high" | "medium" | "low";
  shouldResearch: boolean;
  shouldFindHelp: boolean;
  sources: AdvocateSource[];
};
