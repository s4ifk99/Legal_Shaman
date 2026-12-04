/**
 * Advocate mode: conversational agent that extracts and remembers structured case facts
 */

export type CaseFacts = {
  amounts?: string[]; // e.g., ["£1,200 deposit", "£500 advance rent"]
  dates?: string[]; // e.g., ["moved out six weeks ago", "lease ended 15 Oct"]
  parties?: string[]; // e.g., ["landlord John Smith", "letting agent Acme Properties"]
  tenancyType?: string; // e.g., "12-month AST", "rolling monthly", "lodger"
  employmentType?: string; // e.g., "employee", "worker", "zero hours", "self-employed"
  documentsHeld?: string[]; // e.g., ["tenancy agreement", "deposit protection certificate missing"]
  deadlines?: string[]; // e.g., ["must respond by 10 Jan", "tribunal deadline 20 Dec"]
  goal?: string; // what they want: "get deposit back", "challenge dismissal", "stop eviction"
  stage?: string; // where they are: "pre-action", "letter sent", "court claim issued"
  missing?: string[]; // key unknowns: "deposit scheme name", "dismissal letter date"
  location?: string; // e.g., "Tunbridge Wells", "Glasgow", "online workplace"
  matterType?: string; // classified kind: housing, employment, consumer, etc.
};

export type AdvocateTurnRequest = {
  userMessage: string;
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>;
  currentFacts: CaseFacts;
  matterType?: string | null;
  /** The user's UK nation, when known (stored on the case). Falls back to location / the story. */
  nation?: import("@/lib/cases/nation").Nation | null;
};

export type AdvocateSource = {
  title: string;
  url: string;
};

export type AdvocateTurnResponse = {
  reply: string;
  updatedFacts: CaseFacts;
  nextQuestion?: string;
  confidence: "high" | "medium" | "low";
  shouldResearch: boolean; // true when enough facts to retrieve guidance
  shouldFindHelp: boolean; // true when ready to suggest solicitor/free advice
  sources: AdvocateSource[]; // wiki pages retrieved and passed to model (max 3, deduped)
};
