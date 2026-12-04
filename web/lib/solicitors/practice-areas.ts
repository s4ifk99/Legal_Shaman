/**
 * Which practice areas on the register count as "relevant" for a case type.
 *
 * Two vocabularies exist in the search index:
 *  - SRA firms (`entityType: sra_organisation`): "Family Law", "Landlord and Tenant", …
 *  - Legal-aid providers (GOV.UK directory): "Family", "Housing", "Debt", …
 *
 * "Debt" must go to debt / insolvency / consumer-credit areas — never "Commercial Law"
 * (whose related areas include corporate insolvency and used to surface "ASIA DEBT
 * MANAGEMENT HONG KONG").
 */
import type { SraSearchPayload } from "@/lib/coherence/sraQuery";

export type PracticeFlags = Pick<
  SraSearchPayload,
  | "wantHousing"
  | "wantEmployment"
  | "wantImmigration"
  | "wantConsumer"
  | "wantCar"
  | "wantMotoring"
  | "wantDefamation"
  | "wantFamily"
  | "wantDebt"
  | "wantPersonalInjury"
  | "wantLitigation"
  | "wantCrime"
>;

const SRA_AREAS = {
  family: ["Family Law"],
  housing: ["Landlord and Tenant"],
  employment: ["Employment Law", "Discrimination and Equality"],
  immigration: ["Immigration Law"],
  debt: [
    "Debt",
    "Insolvency",
    "Consumer Law",
    "Financial Mis-selling",
    "Loans, Credit Cards and Unaffordable Lending",
    "Small Claims and County Court",
  ],
  consumer: [
    "Consumer Law",
    "Poor Services and Traders",
    "Faulty Goods and Refunds",
    "Car Finance and PCP Disputes",
    "Online Shopping and Distance Selling",
    "Small Claims and County Court",
    "Parking and PCNs",
    "Travel and Holiday Disputes",
  ],
  motoring: ["Motoring Offences", "Criminal Defence"],
  crime: ["Criminal Defence", "Motoring Offences", "Prison Law"],
  defamation: ["Defamation and Media Law"],
  personalInjury: ["Personal Injury", "Clinical Negligence"],
  neighbour: ["Neighbour Disputes", "Landlord and Tenant", "Small Claims and County Court"],
  benefits: [
    "Welfare Benefits",
    "Community Care",
    "Human Rights",
    "Public Law and Judicial Review",
    "Discrimination and Equality",
    "Mental Health Law",
  ],
  /** Everyday civil disputes — used when nothing narrower is known. */
  general: [
    "Landlord and Tenant",
    "Employment Law",
    "Family Law",
    "Consumer Law",
    "Personal Injury",
    "Neighbour Disputes",
    "Small Claims and County Court",
  ],
} as const;

const LEGAL_AID_AREAS = {
  family: ["Family", "Family Law", "Mediation"],
  housing: ["Housing", "Landlord and Tenant", "Housing disrepair", "Possession", "housing homelessness"],
  // Civil legal aid covers employment only for discrimination, and the register has no such label.
  employment: ["Discrimination"],
  immigration: ["Immigration", "Modern Slavery"],
  debt: ["Debt", "debt management", "Insolvency"],
  consumer: ["Consumer Law", "Small claims", "Energy and utilities", "Travel"],
  motoring: ["Motoring offences", "Criminal Defence", "Crime"],
  crime: ["Criminal Defence", "Crime", "Prison Law", "Motoring offences"],
  defamation: [],
  personalInjury: ["Personal injury", "Clinical Negligence"],
  neighbour: ["Housing", "Landlord and Tenant"],
  benefits: ["Community care", "Public Law and Judicial Review", "human rights", "Mental Health Law", "Mental Health"],
  general: ["Housing", "Family", "Debt", "Community care", "Immigration"],
} as const;

type Vocab = typeof SRA_AREAS | typeof LEGAL_AID_AREAS;

function collect(vocab: Vocab, flags: PracticeFlags, kind: string | null | undefined): string[] {
  const out = new Set<string>();
  const add = (xs: readonly string[]) => xs.forEach((x) => out.add(x));

  if (flags.wantFamily) add(vocab.family);
  if (flags.wantHousing) add(vocab.housing);
  if (flags.wantEmployment) add(vocab.employment);
  if (flags.wantImmigration) add(vocab.immigration);
  if (flags.wantDebt) add(vocab.debt);
  if (flags.wantConsumer || flags.wantCar) add(vocab.consumer);
  if (flags.wantMotoring) add(vocab.motoring);
  if (flags.wantCrime) add(vocab.crime);
  if (flags.wantDefamation) add(vocab.defamation);
  if (flags.wantPersonalInjury) add(vocab.personalInjury);
  if (kind === "benefits") add(vocab.benefits);
  if (kind === "neighbour") add(vocab.neighbour);

  // "litigation" is the catch-all lane set for general / neighbour: only use it when it is the
  // *only* lane, and let `kind` pick the narrower list.
  if (!out.size && (flags.wantLitigation || kind === "general" || !kind)) add(vocab.general);
  return [...out];
}

export function sraPracticeAreasFor(flags: PracticeFlags, kind?: string | null): string[] {
  return collect(SRA_AREAS, flags, kind);
}

export function legalAidPracticeAreasFor(flags: PracticeFlags, kind?: string | null): string[] {
  return collect(LEGAL_AID_AREAS, flags, kind);
}

/** True when civil legal aid essentially isn't available for this case type's register labels. */
export function legalAidLikelyOutOfScope(flags: PracticeFlags): boolean {
  return flags.wantEmployment && !flags.wantFamily && !flags.wantHousing && !flags.wantDebt && !flags.wantImmigration;
}
