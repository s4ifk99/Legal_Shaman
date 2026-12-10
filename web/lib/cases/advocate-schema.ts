import { z } from "zod";
import type { CaseArea, HelpUrgency, SuggestedHelpDoor } from "@/lib/cases/advocate-types";

// Models sometimes return null, "" or the wrong shape (e.g. employmentType as an array).
// Normalise before validating so one odd field never turns into a 500.
const optString = z.preprocess((v) => {
  if (v == null) return undefined;
  if (Array.isArray(v)) {
    const joined = v.map((x) => String(x ?? "").trim()).filter(Boolean).join(", ");
    return joined || undefined;
  }
  if (typeof v === "string") return v.trim() || undefined;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return undefined;
}, z.string().optional());

const reqString = (fallback: string) =>
  z.preprocess((v) => {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    return fallback;
  }, z.string());

const optStringArray = z.preprocess((v) => {
  if (v == null) return undefined;
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  return undefined;
}, z.array(z.string()).optional());

const reqStringArray = z.preprocess((v) => {
  if (v == null) return [];
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  return [];
}, z.array(z.string()));

const boolFlag = (fallback = false) =>
  z.preprocess((v) => {
    if (typeof v === "boolean") return v;
    if (v === "true" || v === 1) return true;
    if (v === "false" || v === 0) return false;
    return fallback;
  }, z.boolean());

const CASE_AREAS: readonly CaseArea[] = [
  "family",
  "housing",
  "employment",
  "consumer",
  "debt",
  "wills-probate",
  "immigration",
  "crime",
  "benefits",
  "education",
  "personal-injury",
  "other",
];

const URGENCIES: readonly HelpUrgency[] = ["emergency", "urgent", "standard"];

const HELP_DOORS: readonly SuggestedHelpDoor[] = [
  "free-advice",
  "mediator",
  "solicitor",
  "legal-aid",
];

function normaliseArea(v: unknown): CaseArea {
  if (typeof v !== "string") return "other";
  const slug = v.trim().toLowerCase().replace(/[\s_/]+/g, "-");
  if ((CASE_AREAS as readonly string[]).includes(slug)) return slug as CaseArea;
  if (/probate|will|estate|inherit/.test(slug)) return "wills-probate";
  if (/divorce|child|custody|matrimon/.test(slug)) return "family";
  if (/rent|tenant|landlord|evict|homeless|property/.test(slug)) return "housing";
  if (/work|dismiss|redundan|wage|tribunal/.test(slug)) return "employment";
  if (/injury|negligen|accident/.test(slug)) return "personal-injury";
  if (/criminal|police|arrest/.test(slug)) return "crime";
  if (/visa|asylum|deport/.test(slug)) return "immigration";
  if (/uc|universal|dwp|welfare/.test(slug)) return "benefits";
  if (/school|sen|ehcp|universit/.test(slug)) return "education";
  return "other";
}

function normaliseUrgency(v: unknown): HelpUrgency {
  if (typeof v !== "string") return "standard";
  const s = v.trim().toLowerCase();
  if ((URGENCIES as readonly string[]).includes(s)) return s as HelpUrgency;
  return "standard";
}

function normaliseSuggestedHelp(v: unknown): SuggestedHelpDoor[] {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  const out: SuggestedHelpDoor[] = [];
  for (const item of arr) {
    const slug = String(item ?? "")
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "-");
    if ((HELP_DOORS as readonly string[]).includes(slug) && !out.includes(slug as SuggestedHelpDoor)) {
      out.push(slug as SuggestedHelpDoor);
    }
  }
  return out;
}

export const HelpRoutingSchema = z.object({
  needsFreeAdvice: boolFlag(false),
  needsMediator: boolFlag(false),
  needsSolicitor: boolFlag(false),
  legalAidOnly: z.preprocess(
    (v) => (typeof v === "boolean" ? v : v === "true" ? true : undefined),
    z.boolean().optional(),
  ),
  miamApplies: z.preprocess(
    (v) => (typeof v === "boolean" ? v : v === "true" ? true : undefined),
    z.boolean().optional(),
  ),
  urgency: z.preprocess(normaliseUrgency, z.enum(["emergency", "urgent", "standard"])),
  reasons: reqStringArray,
});

const PartySchema = z.preprocess((v) => {
  if (typeof v === "string" && v.trim()) return { role: v.trim() };
  if (v && typeof v === "object") return v;
  return { role: "party" };
}, z.object({
  role: reqString("party"),
  relationship: optString,
}));

const TimelineEventSchema = z.preprocess((v) => {
  if (typeof v === "string" && v.trim()) return { event: v.trim() };
  if (v && typeof v === "object") return v;
  return { event: "" };
}, z.object({
  date: optString,
  event: reqString(""),
}));

export const CaseSummarySchema = z.object({
  headline: reqString(""),
  category: z.preprocess(
    (v) => (v && typeof v === "object" ? v : {}),
    z.object({
      area: z.preprocess(
        normaliseArea,
        z.enum([
          "family",
          "housing",
          "employment",
          "consumer",
          "debt",
          "wills-probate",
          "immigration",
          "crime",
          "benefits",
          "education",
          "personal-injury",
          "other",
        ]),
      ),
      subtype: optString,
      nation: optString,
    }),
  ),
  parties: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(PartySchema)),
  keyFacts: reqStringArray,
  timeline: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(TimelineEventSchema).transform((items) => items.filter((i) => i.event.length > 0)),
  ),
  documents: z.preprocess(
    (v) => (v && typeof v === "object" ? v : {}),
    z.object({
      have: reqStringArray,
      missing: reqStringArray,
    }),
  ),
  unknowns: reqStringArray,
  userGoal: reqString(""),
  urgency: z.preprocess(normaliseUrgency, z.enum(["emergency", "urgent", "standard"])),
  deadlines: reqStringArray,
  stepsAlreadyTaken: reqStringArray,
  suggestedHelp: z.preprocess(
    normaliseSuggestedHelp,
    z.array(z.enum(["free-advice", "mediator", "solicitor", "legal-aid"])),
  ),
});

export const CaseFactsSchema = z.object({
  amounts: optStringArray,
  dates: optStringArray,
  parties: optStringArray,
  tenancyType: optString,
  employmentType: optString,
  documentsHeld: optStringArray,
  deadlines: optStringArray,
  goal: optString,
  stage: optString,
  missing: optStringArray,
  location: optString,
  matterType: optString,
  stepsAlreadyTaken: optStringArray,
});

const DEFAULT_HELP_ROUTING = {
  needsFreeAdvice: false,
  needsMediator: false,
  needsSolicitor: false,
  urgency: "standard" as const,
  reasons: [] as string[],
};

export const TurnResponseSchema = z.object({
  reply: z.string().min(1),
  updatedFacts: z.preprocess((v) => (v && typeof v === "object" ? v : {}), CaseFactsSchema),
  nextQuestion: optString,
  quickReplies: optStringArray,
  checklist: optStringArray,
  helpRouting: z.preprocess(
    (v) => (v && typeof v === "object" ? v : DEFAULT_HELP_ROUTING),
    HelpRoutingSchema,
  ),
  caseSummary: z.preprocess(
    (v) => (v && typeof v === "object" ? v : undefined),
    CaseSummarySchema.optional(),
  ),
  confidence: z.preprocess(
    (v) => (v === "high" || v === "medium" || v === "low" ? v : "medium"),
    z.enum(["high", "medium", "low"]),
  ),
  shouldResearch: boolFlag(false),
  shouldFindHelp: boolFlag(false),
});
