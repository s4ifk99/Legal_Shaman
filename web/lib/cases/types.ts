import type { DisputeKind } from "@/lib/cases/dispute-context";

export type FundingKnowledge = "never_heard" | "heard" | "used_before";

export type FundingPreference =
  | "legal_aid"
  | "pro_bono"
  | "fixed_fee"
  | "private"
  | "unsure"
  | "insurance";

export type CaseStatus = "open" | "exploring" | "contacted" | "handed_off";

export type ActionPlanDoorType =
  | "free_advice"
  | "legal_aid"
  | "directory"
  | "self_help"
  | "paid";

export type ActionPlanStep = {
  id: string;
  label: string;
  detail: string;
  doorType?: ActionPlanDoorType;
  url?: string;
  spendAdvice?: string;
  /** Optional when-to-do band for the timeline strip */
  whenBand?: "this_week" | "before_deadline" | "later";
  dueHint?: string;
  wikiPath?: string;
  wikiTitle?: string;
};

/** Dated checklist for the plan UI */
export type ActionPlanTimelineItem = {
  id: string;
  band: "this_week" | "before_deadline" | "later";
  label: string;
  detail: string;
  dueHint?: string;
  wikiPath?: string;
  wikiTitle?: string;
};

export type ActionPlanFreeService = {
  id: string;
  name: string;
  blurb: string;
  url?: string;
  phone?: string;
  /** Nations this service covers (lib/cases/nation.ts). Omitted = UK-wide unless a rule says otherwise. */
  nations?: import("@/lib/cases/nation").NationCoverage;
};

/** Published or indexed fee info for the matter the client is exploring. */
export type ActionPlanSolicitorCosts = {
  serviceLabel: string;
  summary: string;
  sourceUrl?: string;
  /** True when SRA price-transparency rules cover this service category. */
  sraRequired?: boolean;
};

/** On-platform review snapshot (we keep people on Legal Shaman). */
export type ActionPlanSolicitorReview = {
  rating?: number;
  reviewCount?: number;
  summary?: string;
  snippets?: Array<{ text: string; source?: string }>;
};

/** SRA-register firm suggested after the client opts to speak to a solicitor. */
export type ActionPlanSolicitor = {
  id: string;
  name: string;
  blurb: string;
  url?: string;
  phone?: string;
  email?: string;
  city?: string;
  postcode?: string;
  sraId?: string;
  matchReason?: string;
  legalAid?: boolean;
  website?: string;
  /** `mediator` for family mediation providers (mediator mode); absent means a solicitor. */
  providerType?: "solicitor" | "mediator";
  /** Where a mediator listing came from. */
  listingSource?: "legal_aid_directory" | "sra_register";
  /** Straight-line miles from the user's location (only set when a location was searched). */
  distanceMiles?: number;
  /** True only when the firm is within the "local" radius of the user's location. */
  isLocal?: boolean;
  publishedCosts?: ActionPlanSolicitorCosts | null;
  reviews?: ActionPlanSolicitorReview | null;
};

/** One door on the claim-financing map (free → insurance → CFA/ATE → funders). */
export type ActionPlanFinancingOption = {
  id: string;
  title: string;
  blurb: string;
  likelihood?: "often" | "sometimes" | "rare" | "unlikely";
  url?: string;
  sourceLabel?: string;
};

export type ActionPlanFinancingContact = {
  id: string;
  name: string;
  role: "funder" | "broker" | "marketplace" | "guidance";
  blurb: string;
  url?: string;
};

export type ActionPlanFinancingMap = {
  complexity: "standard" | "complex";
  complexityReason: string;
  honestNote: string;
  options: ActionPlanFinancingOption[];
  contacts: ActionPlanFinancingContact[];
};

export type ActionPlanLegalAidDoor = {
  id: string;
  title: string;
  band: "often" | "sometimes" | "rare" | "rarely_or_never";
  summary: string;
  examples?: string[];
  url?: string;
};

export type ActionPlanLegalAidMap = {
  scopeBand: "often" | "sometimes" | "rare" | "rarely_or_never";
  headline: string;
  outOfScopeNote: string;
  meritsNote: string;
  honestNote: string;
  likelihood?: "likely" | "possible" | "unlikely" | "unsure" | null;
  doors: ActionPlanLegalAidDoor[];
  meansRules: Array<{ id: string; title: string; summary: string; url?: string }>;
  nextSteps: string[];
  checkUrl: string;
  findProviderUrl: string;
};

export type ActionPlanUcDoor = {
  id: string;
  title: string;
  band: "do_now" | "usual_next" | "if_needed" | "rare";
  summary: string;
  deadlineHint?: string;
  url?: string;
};

export type ActionPlanUcLawTopic = {
  id: string;
  title: string;
  rightInPlainEnglish: string;
  whatItMeansForYou: string;
  sourceUrl?: string;
  sourceLabel?: string;
};

export type ActionPlanUcMap = {
  stage: string;
  headline: string;
  lawTopics: ActionPlanUcLawTopic[];
  entitlementLikelihood: "likely" | "possible" | "unlikely" | "unsure";
  entitlementSummary: string;
  appealLikelihood: "likely" | "possible" | "unlikely" | "unsure";
  appealSummary: string;
  processDoors: ActionPlanUcDoor[];
  helpDoors: ActionPlanFreeService[];
  evidenceTips: string[];
  financingNote: string;
  legalAidNote: string;
  nextSteps: string[];
  honestNote: string;
  checkUrl: string;
  appealUrl: string;
  eligibilityUrl: string;
};

export type ActionPlan = {
  steps: ActionPlanStep[];
  /** Dated “this week / before deadline / later” strip */
  timeline?: ActionPlanTimelineItem[];
  /** The user's UK nation the plan was built for (null = not known yet). */
  nation?: import("@/lib/cases/nation").Nation | null;
  /** Relevant free doors for this dispute type */
  freeServices?: ActionPlanFreeService[];
  /** Matched SRA firms when the client asked for a solicitor */
  matchedSolicitors?: ActionPlanSolicitor[];
  /** Matched mediators (PR #131 mediator mode) when mediation fits */
  matchedMediators?: ActionPlanSolicitor[];
  /** Structured routing metadata from advisor */
  helpRouting?: import("@/lib/cases/advocate-types").HelpRouting | null;
  /** Neutral third-person handoff summary */
  caseSummary?: import("@/lib/cases/advocate-types").CaseSummary | null;
  solicitorMatchMode?: "local" | "online" | "reviews" | "unsure";
  solicitorLocation?: string | null;
  /** Full financing menu + selective funders/brokers */
  financingMap?: ActionPlanFinancingMap | null;
  /** Civil legal aid scope + means knowledge for this claim type */
  legalAidMap?: ActionPlanLegalAidMap | null;
  /** Universal Credit / benefits claim path map */
  universalCreditMap?: ActionPlanUcMap | null;
  /** Pro Bono Week guide attribution for free-advice doors */
  freeAdviceGuide?: {
    nation: import("@/lib/cases/nation").Nation | "unknown";
    nationLabel: string;
    hubUrl: string;
    pdfUrl: string;
    pdfLabel: string;
    notes: string[];
  } | null;
  updatedAt: string;
};

export type CaseAttachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** Local data URL for small uploads in v1 */
  dataUrl?: string;
  uploadedAt: string;
  /** Vision/OCR extract when the document was analysed */
  extractedBrief?: import("@/lib/cases/document-brief").DocumentBrief | null;
};

export type CaseProfileAnswers = {
  disputeStory?: string;
  /** Latest document extract summary seeded into the story */
  documentBriefSummary?: string;
  documentBriefs?: Array<{
    fileName: string;
    analyzedAt: string;
    brief: import("@/lib/cases/document-brief").DocumentBrief;
  }>;
  disputeKind?: DisputeKind;
  /** How many times we asked the client to flesh out a thin story */
  storyDeepenCount?: number;
  /** Answers keyed by dispute question id */
  disputeAnswers?: Record<string, string>;
  /** Advocate mode: structured case facts extracted from conversation */
  caseFacts?: import("@/lib/cases/advocate-types").CaseFacts;
  /** Structured routing metadata from advisor */
  helpRouting?: import("@/lib/cases/advocate-types").HelpRouting;
  /** Categorised, neutral third-person handoff summary */
  caseSummary?: import("@/lib/cases/advocate-types").CaseSummary;
  /** Number of consecutive vague/unclear answers for escalation tracking */
  vagueTurns?: number;
  /** True once vague escalation has fired */
  escalatedToSummary?: boolean;
  processAwareness?: string;
  /**
   * After the story: researching the law vs finding someone local to speak to.
   * Local help (solicitor / free advice) only when they ask for a person.
   */
  helpIntent?: "research" | "local";
  /** Early interest in speaking to a human (e.g. about divorce). */
  wantSpeakToSomeone?: string;
  /** How to match an SRA solicitor: local, online, or by reviews. */
  solicitorMatchMode?: "local" | "online" | "reviews" | "unsure";
  /** Town / postcode when they want someone local. */
  solicitorLocation?: string;
  optionsExplanation?: string;
  optionsClarify?: string;
  /** Whether they’ve already used free services that may apply. */
  freeServicesTried?: string;
  /** Universal Credit rights / entitlement screen answers */
  ucAnswers?: Record<string, string>;
  ucEntitlementLikelihood?: "likely" | "possible" | "unlikely" | "unsure";
  ucAppealLikelihood?: "likely" | "possible" | "unlikely" | "unsure";
  ucRightsSummary?: string;
  legalAidHeard?: string;
  /** Legacy single answer — prefer legalAidAnswers */
  legalAidQualify?: string;
  /** Screening answers keyed by LegalAidScreenId */
  legalAidAnswers?: Record<string, string>;
  legalAidLikelihood?: "likely" | "possible" | "unlikely" | "unsure";
  legalAidSummary?: string;
  freeAdviceFirst?: string;
  openToPaying?: string;
  insuranceCover?: string;
  /**
   * The user's UK nation, stored on the case (see lib/cases/nation.ts).
   * Derived from a postcode / place names / the story, or asked once.
   */
  nation?: import("@/lib/cases/nation").Nation;
  /** How `nation` was decided: explicit answer, postcode, place name, or the story. */
  nationSource?: import("@/lib/cases/nation").NationSource;
  /** @deprecated legacy mirror of `nation` (older saved cases); read via nationFromAnswers(). */
  ukNation?: import("@/lib/cases/nation").Nation | "unknown";
};

export type CaseRecord = {
  id: string;
  userId: string;
  title: string;
  summary: string | null;
  matterType: string | null;
  jurisdiction: string | null;
  locationHint: string | null;
  /** UK nation of the user, read from profileAnswers (no DB column). See lib/cases/nation.ts. */
  nation: import("@/lib/cases/nation").Nation | null;
  status: CaseStatus;
  fundingKnowledge: FundingKnowledge | null;
  fundingPreference: FundingPreference | null;
  fundingNotes: string | null;
  profileAnswers: CaseProfileAnswers | null;
  actionPlan: ActionPlan | null;
  attachments: CaseAttachment[] | null;
  sessionSnapshot: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type CaseUpsertInput = {
  title?: string;
  summary?: string | null;
  matterType?: string | null;
  jurisdiction?: string | null;
  locationHint?: string | null;
  status?: CaseStatus;
  fundingKnowledge?: FundingKnowledge | null;
  fundingPreference?: FundingPreference | null;
  fundingNotes?: string | null;
  profileAnswers?: CaseProfileAnswers | null;
  actionPlan?: ActionPlan | null;
  attachments?: CaseAttachment[] | null;
  sessionSnapshot?: Record<string, unknown> | null;
};
