/**
 * Legal-aid provider search by area of law, and mediator search.
 *
 * Pure logic over an injected `NearbySearchFn` (no server-only import) so it is unit tested;
 * `lib/cases/match-solicitors.ts` wires in the real Typesense search.
 *
 * Solicitor mode
 *   - Case → area(s) → directory category slugs (lib/solicitors/legal-aid-area).
 *   - Family mediation is never returned (it has its own mode).
 *   - Only when no area is recognised, or nothing in that area exists within the widest radius,
 *     do we fall back to the nearest legal-aid providers of any type, and we say so.
 *
 * Mediator mode
 *   - `family-mediation` legal-aid listings (GOV.UK directory), plus SRA-regulated firms that
 *     offer family mediation by name, ranked together by distance.
 */
import {
  areaLabels,
  categoriesForAreas,
  looksLikeMediationService,
  MEDIATION_CATEGORY,
  MEDIATOR_NAME,
  type LegalAidArea,
} from "@/lib/solicitors/legal-aid-area";
import {
  findNearbyFirms,
  type NearbyFirm,
  type NearbyResult,
  type NearbySearchFn,
} from "@/lib/solicitors/nearby";
import { dedupeBy, firmDedupeKey, normaliseFirmName } from "@/lib/solicitors/admissibility";

type Origin = { lat: number; lng: number };

export type LegalAidSolicitorSearch = {
  firms: NearbyFirm[];
  nearby: NearbyResult;
  /** `specialist`: filtered to the case's area(s). `nearest_fallback`: nearest providers of any kind. */
  basis: "specialist" | "nearest_fallback";
  areas: LegalAidArea[];
  categories: string[];
  /** Plain sentence shown above the list when the basis is a fallback. */
  basisNotice?: string;
};

const notMediation = (f: NearbyFirm) => !looksLikeMediationService(f.name);

export async function searchLegalAidSolicitors(args: {
  origin: Origin;
  areas: LegalAidArea[];
  limit: number;
  offset?: number;
  search: NearbySearchFn;
}): Promise<LegalAidSolicitorSearch> {
  const categories = categoriesForAreas(args.areas);
  const base = {
    origin: args.origin,
    legalAidOnly: true,
    limit: args.limit,
    offset: args.offset,
    search: args.search,
    practiceAreas: [] as string[],
    excludeCategories: [MEDIATION_CATEGORY],
    accept: notMediation,
  };

  if (categories.length) {
    const specialist = await findNearbyFirms({ ...base, categories });
    if (specialist.firms.length) {
      return { firms: specialist.firms, nearby: specialist, basis: "specialist", areas: args.areas, categories };
    }
  }

  const nearest = await findNearbyFirms(base);
  const basisNotice = categories.length
    ? `We couldn't find a legal aid provider for ${areaLabels(args.areas)} within 200 miles, so these are the nearest legal aid providers of any kind. They may not do this type of work — ask before you rely on them.`
    : "We couldn't tell which area of law this is, so these are the nearest legal aid providers of any kind, not specialists. Tell us a little more (for example immigration, family, a claim against the police, discrimination) to find specialists.";
  return {
    firms: nearest.firms,
    nearby: nearest,
    basis: "nearest_fallback",
    areas: args.areas,
    categories,
    basisNotice,
  };
}

export type MediatorSource = "legal_aid" | "sra";
export type MediatorFirm = NearbyFirm & { mediatorSource: MediatorSource };

export type MediatorSearch = {
  firms: MediatorFirm[];
  nearby: NearbyResult;
};

const FAMILYISH = /family|divorce|child|separat|relationship/i;

/** An SRA firm counts as a family mediator if it says mediation in its name and does family work. */
export function isFamilyMediationFirm(f: NearbyFirm): boolean {
  return MEDIATOR_NAME.test(f.name) && (FAMILYISH.test(f.name) || FAMILYISH.test(f.workArea));
}

export async function searchMediators(args: {
  origin: Origin;
  limit: number;
  offset?: number;
  search: NearbySearchFn;
}): Promise<MediatorSearch> {
  const want = (args.offset ?? 0) + args.limit;
  const common = { origin: args.origin, practiceAreas: [] as string[], limit: want * 2, search: args.search };
  const [legalAid, sra] = await Promise.allSettled([
    findNearbyFirms({ ...common, legalAidOnly: true, categories: [MEDIATION_CATEGORY] }),
    findNearbyFirms({ ...common, legalAidOnly: false, titleQuery: "mediat", accept: isFamilyMediationFirm }),
  ]);
  if (legalAid.status === "rejected" && sra.status === "rejected") throw legalAid.reason;

  const rows: MediatorFirm[] = [];
  if (legalAid.status === "fulfilled") {
    for (const f of legalAid.value.firms) rows.push({ ...f, mediatorSource: "legal_aid" });
  }
  if (sra.status === "fulfilled") {
    for (const f of sra.value.firms) rows.push({ ...f, mediatorSource: "sra" });
  }
  rows.sort(
    (a, b) =>
      Math.round(a.distanceMiles * 10) - Math.round(b.distanceMiles * 10) ||
      Number(Boolean(b.phone)) - Number(Boolean(a.phone)) ||
      a.name.localeCompare(b.name),
  );
  const unique = dedupeBy(rows, (f) => [
    firmDedupeKey(f.name, f.postcode),
    f.phone ? `ph:${normaliseFirmName(f.name)}|${f.phone.replace(/\D/g, "")}` : "",
  ]);
  const firms = unique.slice(args.offset ?? 0, want);
  const searched = Math.max(
    legalAid.status === "fulfilled" ? legalAid.value.searchedRadiusMiles : 0,
    sra.status === "fulfilled" ? sra.value.searchedRadiusMiles : 0,
  );
  return {
    firms,
    nearby: {
      firms,
      nearestMiles: firms.length ? firms[0].distanceMiles : null,
      localCount: firms.filter((f) => f.isLocal).length,
      searchedRadiusMiles: searched,
    },
  };
}
