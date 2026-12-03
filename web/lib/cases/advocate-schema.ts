import { z } from "zod";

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

const optStringArray = z.preprocess((v) => {
  if (v == null) return undefined;
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  return undefined;
}, z.array(z.string()).optional());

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
});

export const TurnResponseSchema = z.object({
  reply: z.string().min(1),
  updatedFacts: z.preprocess((v) => (v && typeof v === "object" ? v : {}), CaseFactsSchema),
  nextQuestion: optString,
  confidence: z.preprocess(
    (v) => (v === "high" || v === "medium" || v === "low" ? v : "medium"),
    z.enum(["high", "medium", "low"]),
  ),
  shouldResearch: z.preprocess((v) => v === true || v === "true", z.boolean()),
  shouldFindHelp: z.preprocess((v) => v === true || v === "true", z.boolean()),
});
