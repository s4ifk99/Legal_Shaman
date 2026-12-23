/**
 * Map Legal Shaman matter / dispute signals onto the BSB's 28 Direct Access
 * areas of practice tags (Barristers' Register).
 */
import type { MatterType } from "@/lib/coherence/types";
import type { DisputeKind } from "@/lib/cases/dispute-context";
import type { PracticeFlags } from "@/lib/solicitors/practice-areas";

/** Canonical BSB Direct Access practice-area tags (28). */
export const BSB_DIRECT_ACCESS_AREAS = [
  "Admiralty",
  "Arbitrator or umpire or mediator",
  "Chancery contentious",
  "Chancery non-contentious",
  "Commercial and Financial Services",
  "Competition",
  "Construction",
  "Crime",
  "Defamation",
  "Employment",
  "European",
  "Family - children",
  "Family - other",
  "Immigration",
  "Insolvency",
  "Intellectual property",
  "International",
  "Landlord & tenant (non-residential)",
  "Landlord & tenant (residential)",
  "Licensing",
  "Other",
  "Other common law",
  "Personal injury",
  "Planning",
  "Professional discipline",
  "Professional negligence",
  "Public Law",
  "Revenue",
] as const;

export type BsbDirectAccessArea = (typeof BSB_DIRECT_ACCESS_AREAS)[number];

const MATTER_TO_BSB: Record<MatterType, readonly string[]> = {
  immigration: ["Immigration"],
  personal_injury: ["Personal injury", "Professional negligence"],
  housing: [
    "Landlord & tenant (residential)",
    "Landlord & tenant (non-residential)",
    "Public Law",
  ],
  conveyancing: ["Chancery non-contentious", "Landlord & tenant (residential)"],
  employment: ["Employment", "Professional discipline"],
  family: ["Family - children", "Family - other"],
  debt: ["Insolvency", "Commercial and Financial Services", "Other common law"],
  consumer: ["Other common law", "Commercial and Financial Services"],
  crime: ["Crime"],
  other: ["Other", "Other common law", "Public Law"],
  unknown: [],
};

const KIND_TO_BSB: Record<DisputeKind, readonly string[]> = {
  divorce: ["Family - children", "Family - other"],
  housing: [
    "Landlord & tenant (residential)",
    "Landlord & tenant (non-residential)",
    "Public Law",
  ],
  employment: ["Employment", "Professional discipline"],
  consumer: ["Other common law", "Commercial and Financial Services"],
  debt: ["Insolvency", "Commercial and Financial Services", "Other common law"],
  neighbour: ["Other common law", "Landlord & tenant (residential)"],
  benefits: ["Public Law", "Other"],
  general: ["Other", "Other common law", "Public Law"],
};

/** Practice flags (Ask the Shaman / SRA lanes) → BSB tags. */
export function bsbAreasForFlags(flags: PracticeFlags, kind?: string | null): string[] {
  const out = new Set<string>();
  const add = (xs: readonly string[]) => xs.forEach((x) => out.add(x));

  if (flags.wantFamily) add(MATTER_TO_BSB.family);
  if (flags.wantHousing) add(MATTER_TO_BSB.housing);
  if (flags.wantEmployment) add(MATTER_TO_BSB.employment);
  if (flags.wantImmigration) add(MATTER_TO_BSB.immigration);
  if (flags.wantDebt) add(MATTER_TO_BSB.debt);
  if (flags.wantConsumer || flags.wantCar) add(MATTER_TO_BSB.consumer);
  if (flags.wantMotoring || flags.wantCrime) add(MATTER_TO_BSB.crime);
  if (flags.wantDefamation) out.add("Defamation");
  if (flags.wantPersonalInjury) add(MATTER_TO_BSB.personal_injury);
  if (kind === "benefits") add(KIND_TO_BSB.benefits);
  if (kind === "neighbour") add(KIND_TO_BSB.neighbour);
  if (kind && kind in KIND_TO_BSB) add(KIND_TO_BSB[kind as DisputeKind]);

  if (!out.size) add(MATTER_TO_BSB.other);
  return [...out];
}

export function bsbAreasForMatter(matterType: MatterType): string[] {
  const areas = MATTER_TO_BSB[matterType] || [];
  if (areas.length) return [...areas];
  return [...MATTER_TO_BSB.other];
}

export function bsbAreasForDisputeKind(kind: DisputeKind | null | undefined): string[] {
  if (!kind) return [...MATTER_TO_BSB.other];
  return [...(KIND_TO_BSB[kind] || MATTER_TO_BSB.other)];
}

/** True when a barrister's BSB tags overlap the wanted set (case-insensitive). */
export function barristerMatchesAreas(
  barristerAreas: string[],
  wanted: string[],
): boolean {
  if (!wanted.length) return true;
  const have = new Set(barristerAreas.map((a) => a.trim().toLowerCase()));
  return wanted.some((w) => have.has(w.trim().toLowerCase()));
}
