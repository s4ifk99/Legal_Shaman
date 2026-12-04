/**
 * Which area of law is this problem in, and which legal-aid directory categories serve it?
 *
 * The GOV.UK legal aid import (see lib/legal-aid) tags every provider with a category slug
 * (`immigration-asylum`, `family-law`, …). The solicitor matcher used to filter on loose
 * practice-area *labels* and only knew eight dispute kinds, so an asylum or police-claim story
 * (kind `general`) got arbitrary nearby providers. This module is the single place that turns a
 * case into category slugs.
 *
 * Pure (no server-only import) so it is unit-testable and usable from the search layer.
 */
import type { DisputeKind } from "@/lib/cases/dispute-context";

export type LegalAidArea =
  | "family"
  | "immigration"
  | "police"
  | "discrimination"
  | "modern_slavery"
  | "crime"
  | "housing"
  | "debt"
  | "benefits"
  | "community_care"
  | "mental_health"
  | "education"
  | "clinical_negligence"
  | "public_law";

export const LEGAL_AID_AREAS: readonly LegalAidArea[] = [
  "family",
  "immigration",
  "police",
  "discrimination",
  "modern_slavery",
  "crime",
  "housing",
  "debt",
  "benefits",
  "community_care",
  "mental_health",
  "education",
  "clinical_negligence",
  "public_law",
];

/** Category slugs in the legal-aid directory (web/data/legal-aid-mapping-rules.json). */
export const AREA_CATEGORIES: Record<LegalAidArea, string[]> = {
  family: ["family-law"],
  immigration: ["immigration-asylum"],
  police: ["human-rights"], // "Actions against the Police" maps to human-rights
  discrimination: ["discrimination"],
  modern_slavery: ["modern-slavery"],
  crime: ["criminal-defence"],
  housing: ["housing-homelessness"],
  debt: ["debt-management"],
  benefits: ["benefits-appeals"],
  community_care: ["community-care"],
  mental_health: ["mental-health-law"],
  education: ["education-law"],
  clinical_negligence: ["clinical-negligence"],
  public_law: ["judicial-review"],
};

export const AREA_LABELS: Record<LegalAidArea, string> = {
  family: "family law",
  immigration: "immigration and asylum",
  police: "actions against the police",
  discrimination: "discrimination",
  modern_slavery: "modern slavery",
  crime: "criminal defence",
  housing: "housing",
  debt: "debt",
  benefits: "welfare benefits",
  community_care: "community care",
  mental_health: "mental health",
  education: "education law",
  clinical_negligence: "clinical negligence",
  public_law: "public law / judicial review",
};

/** Mediation is a different service: it is searched in mediator mode, never in solicitor results. */
export const MEDIATION_CATEGORY = "family-mediation";
export const MEDIATOR_NAME = /\bmediat/i;
/** A firm that mentions mediation but is plainly a law firm is still a solicitor. */
const LAW_FIRM_WORDS = /\b(law|legal|solicitors?|llp|advocates?|attorneys?)\b/i;

/** True for a pure mediation service (not a solicitor), judged by name. */
export function looksLikeMediationService(name: string): boolean {
  const n = String(name || "");
  return MEDIATOR_NAME.test(n) && !LAW_FIRM_WORDS.test(n);
}

const KIND_AREAS: Partial<Record<DisputeKind, LegalAidArea>> = {
  divorce: "family",
  housing: "housing",
  debt: "debt",
  benefits: "benefits",
};

const RX = {
  modern_slavery:
    /\b(modern slavery|human trafficking|trafficked|trafficking|forced labou?r|slavery|national referral mechanism|nrm decision|debt bondage|servitude)\b/i,
  immigration:
    /\b(immigration|asylum|refugee|visa|leave to remain|home office|deport\w*|removal from the uk|indefinite leave|settled status|nationality|citizenship|naturali[sz]ation|immigration detention|right to remain|no recourse to public funds|nrpf|sponsor licen[cs]e|biometric residence)\b/i,
  police_subject: /\b(police|police officers?|met police|constabulary|pcso|taser|stop and search|custody sergeant)\b/i,
  police_claim:
    /\b(wrongful(?:ly)?|unlawful(?:ly)?|false(?:ly)?|misconduct|brutal\w*|assault\w*|abus\w*|harass\w*|excessive force|sue|suing|claim\w*|compensation|complain\w*|racial profiling|illegal|mistreat\w*|injur\w*|beaten|battered|handcuff\w*|strip search\w*|detained without)\b/i,
  discrimination:
    /\b(discriminat\w*|equality act|racis[tm]|racially|sexis[tm]|homophob\w*|transphob\w*|disability discrimination|protected characteristic|victimi[sz]ed for|harassed (?:at work|because))\b/i,
  crime:
    /\b(criminal|prosecut\w*|charged with|been charged|interview under caution|voluntary interview|police station|magistrates'?|crown court|bail|remand\w*|duty solicitor|cps|sentenc\w*|plead(?:ing)? guilty|not guilty|prison|recalled to prison|youth court|drink[- ]driving|dui)\b/i,
  arrested: /\b(arrested|arrest)\b/i,
  family:
    /\b(divorce|divorcing|separat\w*|child arrangements?|child contact|contact with (?:my )?(?:child|children|kids)|custody|residence order|spouse|husband|wife|matrimonial|domestic (?:abuse|violence)|family court|parental responsibility|child maintenance|non-molestation|occupation order|financial remedy|prenup|ex[- ]?(?:husband|wife|partner)|care proceedings|special guardianship|adoption|forced marriage|fgm|mediat\w*|miam)\b/i,
  community_care: /\b(community care|care act|social care assessment|care home fees|social worker|carer'?s assessment|continuing healthcare)\b/i,
  mental_health:
    /\b(mental health act|sectioned|detained under the mental|mental capacity|court of protection|deprivation of liberty|dols)\b/i,
  education: /\b(school exclusion|excluded from school|special educational needs|\bsen\b|ehcp|education health and care|school admission)\b/i,
  clinical_negligence: /\b(clinical negligence|medical negligence|misdiagnos\w*|negligent (?:doctor|surgeon|treatment)|birth injury|nhs negligence)\b/i,
  public_law: /\b(judicial review|unlawful decision by (?:the |a )?(?:council|home office|government|department))\b/i,
  housing: /\b(evict\w*|homeless\w*|possession order|section 21|section 8 notice|disrepair|rent arrears|housing benefit)\b/i,
  debt: /\b(bailiff\w*|insolvency|bankruptcy|ccj|debt\b.*(?:court|repossess)|mortgage arrears|repossession)\b/i,
  benefits: /\b(universal credit|pip\b|personal independence payment|benefit (?:sanction|appeal|tribunal)|mandatory reconsideration|esa\b)\b/i,
} as const;

export type DetectedAreas = {
  areas: LegalAidArea[];
  /** Where the answer came from; useful for labelling and tests. */
  basis: "explicit" | "kind" | "story" | "none";
};

export function isLegalAidArea(v: unknown): v is LegalAidArea {
  return typeof v === "string" && (LEGAL_AID_AREAS as readonly string[]).includes(v);
}

/** Areas mentioned in free text, most specific first. */
export function detectAreasInText(text: string): LegalAidArea[] {
  const t = String(text || "");
  if (!t.trim()) return [];
  const out: LegalAidArea[] = [];
  const add = (a: LegalAidArea) => {
    if (!out.includes(a)) out.push(a);
  };
  if (RX.modern_slavery.test(t)) add("modern_slavery");
  if (RX.immigration.test(t)) add("immigration");
  const policeClaim = RX.police_subject.test(t) && RX.police_claim.test(t);
  if (policeClaim) add("police");
  if (RX.discrimination.test(t)) add("discrimination");
  if (RX.crime.test(t) || (!policeClaim && RX.arrested.test(t))) add("crime");
  if (RX.family.test(t)) add("family");
  if (RX.community_care.test(t)) add("community_care");
  if (RX.mental_health.test(t)) add("mental_health");
  if (RX.education.test(t)) add("education");
  if (RX.clinical_negligence.test(t)) add("clinical_negligence");
  if (RX.public_law.test(t)) add("public_law");
  if (RX.housing.test(t)) add("housing");
  if (RX.debt.test(t)) add("debt");
  if (RX.benefits.test(t)) add("benefits");
  return out;
}

/**
 * Decide the legal-aid area(s) for a case.
 * Order: an explicit `area` from the caller, then the dispute kind, then the story text.
 * A kind that has no legal-aid area (employment, consumer, general, …) falls through to the
 * story, so an immigration story sent as `kind: "general"` is still recognised.
 */
export function detectLegalAidAreas(input: {
  kind?: DisputeKind | null;
  story?: string | null;
  area?: string | null;
}): DetectedAreas {
  if (input.area && isLegalAidArea(input.area)) return { areas: [input.area], basis: "explicit" };
  const story = detectAreasInText(input.story || "");
  const fromKind = input.kind ? KIND_AREAS[input.kind] : undefined;
  if (fromKind) {
    // The kind decides; a second, clearly different area in the story is kept as an extra.
    const extras = story.filter((a) => a !== fromKind && (a === "modern_slavery" || a === "police" || a === "discrimination"));
    return { areas: [fromKind, ...extras], basis: "kind" };
  }
  if (story.length) return { areas: story.slice(0, 3), basis: "story" };
  return { areas: [], basis: "none" };
}

export function categoriesForAreas(areas: readonly LegalAidArea[]): string[] {
  return [...new Set(areas.flatMap((a) => AREA_CATEGORIES[a]))];
}

export function areaLabels(areas: readonly LegalAidArea[]): string {
  const labels = areas.map((a) => AREA_LABELS[a]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** Search-box practice hints (see components/search-directory-sidebar.tsx) → area. */
export const PRACTICE_HINT_AREAS: Record<string, LegalAidArea> = {
  family: "family",
  immigration: "immigration",
  criminal_defence: "crime",
  housing: "housing",
  debt: "debt",
  police: "police",
  discrimination: "discrimination",
  modern_slavery: "modern_slavery",
  benefits: "benefits",
};
