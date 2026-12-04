/**
 * Structured dataset of every distinct resource in the three Pro Bono Week /
 * Attorney General's Pro Bono Committee guides (England & Wales Nov 2025,
 * Wales Nov 2024, Scotland Nov 2024).
 *
 * Source of truth: data/pro-bono-guide-resources.json (hand-reviewed; URLs
 * checked 4 Dec 2026). Regenerate with scripts/probono-guides (see README).
 *
 * Server-side only: the full file is ~330 KB. Client code that needs the
 * results subset uses data/pro-bono-guide-services.json via
 * lib/cases/pro-bono-guide-knowledge.ts.
 */
import dataset from "@/data/pro-bono-guide-resources.json";

/**
 * Nation coverage for a service.
 * NOTE (reconcile): the parallel nation-gating fix (fix/nation-gating) is adding a
 * nations coverage field for services; it was not pushed when this was written,
 * so this uses the agreed fallback shape. Swap for its exported type once merged.
 */
export type ServiceNation = "england" | "wales" | "scotland" | "northern_ireland";

export type GuideSourceKey = "england_wales_2025" | "wales_2024" | "scotland_2024";

export type GuideResourceTopic =
  | "general"
  | "pro_bono"
  | "legal_aid"
  | "courts"
  | "benefits"
  | "cost_of_living"
  | "debt"
  | "tax"
  | "business"
  | "housing"
  | "employment"
  | "health_safety"
  | "consumer"
  | "driving"
  | "data_protection"
  | "solicitor_complaint"
  | "family"
  | "children"
  | "domestic_abuse"
  | "immigration"
  | "crime"
  | "prisoners"
  | "discrimination"
  | "disability"
  | "education"
  | "health"
  | "clinical_negligence"
  | "social_care"
  | "mental_health"
  | "bereavement"
  | "inquest"
  | "older_people"
  | "planning"
  | "neighbour"
  | "environment"
  | "human_rights"
  | "judicial_review"
  | "public_inquiry"
  | "veterans";

export type GuideResource = {
  id: string;
  name: string;
  url?: string;
  phone?: string;
  blurb: string;
  topics: GuideResourceTopic[];
  nations: ServiceNation[];
  /** A = national/core door, B = specialist national, C = niche/local/info. */
  tier: "A" | "B" | "C";
  /** Tier A national resources Saif asked to surface first. */
  national: boolean;
  free: boolean;
  proBono: boolean;
  /** "organisations" = helps charities/NGOs, not individuals (hidden from results). */
  audience: "public" | "organisations";
  eligibility?: string;
  /** Directory category slugs (lib/data.ts) this resource fills. */
  categories: string[];
  sources: Array<{ guide: GuideSourceKey; pages: string }>;
  urlStatus: string;
  /** Already listed on the site before this import (by surface). */
  existing: { free: boolean; results: boolean };
  flags?: string[];
};

type DatasetFile = {
  meta: Record<string, unknown>;
  resources: GuideResource[];
};

const DATA = dataset as unknown as DatasetFile;

export const GUIDE_DATASET_META = DATA.meta;

export function allGuideResources(): GuideResource[] {
  return DATA.resources;
}

const TIER_ORDER: Record<GuideResource["tier"], number> = { A: 0, B: 1, C: 2 };

/** Tier A national first, then tier, then name. */
export function compareGuideResources(a: GuideResource, b: GuideResource): number {
  if (a.national !== b.national) return a.national ? -1 : 1;
  const t = TIER_ORDER[a.tier] - TIER_ORDER[b.tier];
  if (t !== 0) return t;
  return a.name.localeCompare(b.name);
}

export function isNationSpecific(r: GuideResource, nation: "wales" | "scotland"): boolean {
  return r.nations.length === 1 && r.nations[0] === nation;
}

export function nationCoverageLabel(nations: ServiceNation[]): string | null {
  const set = new Set(nations);
  if (set.size >= 4) return null; // UK-wide
  if (set.size === 3 && !set.has("northern_ireland")) return "England, Wales & Scotland";
  if (set.size === 2 && set.has("england") && set.has("wales")) return "England & Wales";
  if (set.size === 1) {
    const only = nations[0];
    return only === "northern_ireland"
      ? "Northern Ireland only"
      : `${only.charAt(0).toUpperCase()}${only.slice(1)} only`;
  }
  return nations.map((n) => n.replace("_", " ")).join(", ");
}

export function guideResourcesForCategory(slug: string): GuideResource[] {
  return DATA.resources
    .filter((r) => r.free && r.audience === "public" && r.categories.includes(slug) && (r.url || r.phone))
    .sort(compareGuideResources);
}

export function guideSourceLabel(r: GuideResource): string {
  const label: Record<GuideSourceKey, string> = {
    england_wales_2025: "England & Wales guide (Nov 2025)",
    wales_2024: "Wales guide (Nov 2024)",
    scotland_2024: "Scotland guide (Nov 2024)",
  };
  const first = r.sources[0];
  return first ? `${label[first.guide]}, p. ${first.pages.split(",")[0]}` : "";
}
