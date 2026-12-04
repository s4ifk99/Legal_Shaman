import "server-only";

import type { DisputeKind } from "@/lib/cases/dispute-context";
import type { ActionPlanSolicitor, ActionPlanSolicitorCosts } from "@/lib/cases/types";
import { resolveSraSearchFlags, hasPracticeRoute } from "@/lib/coherence/sraQuery";
import {
  searchSraOrganisationsTypesense,
  type CoherenceSraHit,
} from "@/lib/coherence/server/sra-typesense-search";
import {
  serviceLabelForKind,
  sraRequiresPublishedPrices,
} from "@/lib/cases/solicitor-costs";
import { resolveUkOrigin } from "@/lib/solicitors/uk-location";
import {
  legalAidLikelyOutOfScope,
  sraPracticeAreasFor,
} from "@/lib/solicitors/practice-areas";
import {
  distanceBlurb,
  findNearbyFirms,
  formatMiles,
  locationNotice,
  type NearbyFirm,
} from "@/lib/solicitors/nearby";
import { NearbySearchUnavailable, typesenseNearbySearch } from "@/lib/solicitors/nearby-typesense";
import {
  areaLabels,
  detectLegalAidAreas,
  looksLikeMediationService,
  type LegalAidArea,
} from "@/lib/solicitors/legal-aid-area";
import {
  searchLegalAidSolicitors,
  searchMediators,
  type MediatorFirm,
} from "@/lib/solicitors/legal-aid-matcher";
import type { NearbySearchFn } from "@/lib/solicitors/nearby";
import { coversNation, ENGLAND_WALES } from "@/lib/cases/nation";

export type ProviderType = "solicitor" | "mediator";

/** Family Mediation Council finder (England & Wales). Same link as free-services' fmc-mediation. */
export const FMC_FINDER = {
  name: "Family Mediation Council — find a mediator",
  url: "https://www.familymediationcouncil.org.uk/find-local-mediator/",
  blurb:
    "The FMC register lists accredited family mediators. Check that a mediator is FMC-registered, and ask whether your case qualifies for legal aid mediation.",
  nations: ENGLAND_WALES,
} as const;

export type SolicitorMatchMode = "local" | "online" | "reviews" | "unsure";

function matterTypeForKind(kind: DisputeKind | null | undefined): string {
  switch (kind) {
    case "divorce":
      return "family";
    case "housing":
      return "housing";
    case "employment":
      return "employment";
    case "consumer":
      return "consumer";
    case "debt":
      return "debt";
    case "neighbour":
      return "litigation";
    case "benefits":
      return "public";
    default:
      return "unknown";
  }
}

function publishedCostsForHit(
  hit: CoherenceSraHit,
  kind: DisputeKind | null,
): ActionPlanSolicitorCosts | null {
  const serviceLabel = serviceLabelForKind(kind);
  const sraRequired = sraRequiresPublishedPrices(kind);
  const funding = hit.fundingCapabilities || [];
  const hasFixedFee = funding.some((f) => /fixed_fee|fixed fee/i.test(f));
  // We only surface a concrete costs card when the index has a fee signal.
  // Otherwise the UI offers “Ask for costs” (mailto + brief PDF).
  if (!hasFixedFee && !sraRequired) return null;
  if (hasFixedFee) {
    return {
      serviceLabel,
      summary: `This firm signals fixed-fee options in our index for work that may cover ${serviceLabel}. Confirm the exact package and inclusions with the firm before you instruct.`,
      sourceUrl: hit.website || hit.profileUrl || undefined,
      sraRequired,
    };
  }
  return {
    serviceLabel,
    summary: `SRA price-transparency rules usually require firms to publish prices for ${serviceLabel}. We do not yet have their published figures on Legal Shaman — ask them for costs, or check their website fees page.`,
    sourceUrl: hit.website || undefined,
    sraRequired: true,
  };
}

function sraRegisterUrl(sraId?: string, name?: string): string {
  if (sraId) {
    return `https://www.sra.org.uk/consumers/register/search/?searchText=${encodeURIComponent(sraId)}`;
  }
  if (name) {
    return `https://www.sra.org.uk/consumers/register/search/?searchText=${encodeURIComponent(name)}`;
  }
  return "https://www.sra.org.uk/consumers/register/";
}

function matchReasonFor(
  mode: SolicitorMatchMode,
  hit: { city: string; postcode: string; website: string },
): string {
  const place = [hit.city, hit.postcode].filter(Boolean).join(" · ");
  if (mode === "online") {
    return hit.website
      ? "Online-friendly — firm has a public website"
      : "National SRA match — check how they take instructions";
  }
  if (mode === "reviews") {
    return place
      ? `SRA firm — check public reviews (${place})`
      : "SRA firm — check public reviews before you instruct";
  }
  return place || "SRA-regulated firm";
}

export type SolicitorMatchResult = {
  solicitors: ActionPlanSolicitor[];
  source: "sra_typesense" | "none";
  emptyReason?: string;
  /** One plain sentence about where the firms are, e.g. "The nearest are about 38 miles away". */
  locationNotice?: string;
  /** How the search was anchored when a location was given. */
  searchedNear?: { label: string; localRadiusMiles: number; nearestMiles: number | null };
  providerType?: ProviderType;
  /** Legal-aid searches: were these filtered to the case's area, or the nearest of any kind? */
  matchBasis?: "specialist" | "nearest_fallback";
  /** Legal-aid searches: the areas of law we recognised, e.g. ["immigration"]. */
  areas?: LegalAidArea[];
  /** Set when the list is a fallback (not specialists): shown above the results. */
  matchNotice?: string;
  /** Mediator mode: the people found (solicitors stays empty so the two never mix). */
  mediators?: ActionPlanSolicitor[];
  /** Mediator mode: official finders to check alongside the list. */
  directoryLinks?: Array<{ name: string; url: string; blurb: string }>;
};

function toSolicitorFromNearby(
  f: NearbyFirm,
  kind: DisputeKind | null,
  originLabel: string,
  legalAidOnly: boolean,
): ActionPlanSolicitor {
  const costs = publishedCostsForHit({ fundingCapabilities: f.fundingCapabilities, website: f.website, profileUrl: f.profileUrl } as CoherenceSraHit, kind);
  const reviews =
    f.rating || f.reviewCount
      ? {
          rating: f.rating,
          reviewCount: f.reviewCount,
          summary: f.rating
            ? `Rated ${f.rating.toFixed(1)}${f.reviewCount ? ` from ${f.reviewCount} review${f.reviewCount === 1 ? "" : "s"}` : ""} on Legal Shaman’s index.`
            : f.reviewCount
              ? `${f.reviewCount} review${f.reviewCount === 1 ? "" : "s"} on Legal Shaman’s index.`
              : undefined,
        }
      : null;
  const dist = formatMiles(f.distanceMiles, f.isLocal);
  return {
    id: f.id.startsWith("sra:") || f.id.includes(":") ? f.id : `sra:${f.id}`,
    name: f.name,
    blurb: distanceBlurb(f, originLabel),
    url: f.profileUrl || f.website || sraRegisterUrl(f.sraId, f.name),
    phone: f.phone || undefined,
    email: f.email,
    city: f.city || undefined,
    postcode: f.postcode || undefined,
    sraId: f.sraId || undefined,
    website: f.website || undefined,
    legalAid: f.legalAid || undefined,
    publishedCosts: costs,
    reviews,
    distanceMiles: Math.round(f.distanceMiles * 10) / 10,
    isLocal: f.isLocal,
    matchReason: legalAidOnly
      ? `Legal aid provider on the GOV.UK directory, ${dist} from ${originLabel}`
      : `SRA-authorised firm that lists this area of law, ${dist} from ${originLabel}`,
  };
}

function toMediator(f: MediatorFirm, originLabel: string): ActionPlanSolicitor {
  const base = toSolicitorFromNearby(f, null, originLabel, f.mediatorSource === "legal_aid");
  const dist = formatMiles(f.distanceMiles, f.isLocal);
  return {
    ...base,
    publishedCosts: null,
    providerType: "mediator",
    listingSource: f.mediatorSource === "legal_aid" ? "legal_aid_directory" : "sra_register",
    legalAid: f.mediatorSource === "legal_aid" ? true : undefined,
    matchReason:
      f.mediatorSource === "legal_aid"
        ? `Family mediation provider on the GOV.UK legal aid directory, ${dist} from ${originLabel}`
        : `SRA-regulated firm offering family mediation (not legal-aid listed), ${dist} from ${originLabel}`,
  };
}

export async function matchSolicitorsForCase(input: {
  kind: DisputeKind | null;
  story: string;
  mode: SolicitorMatchMode;
  locationHint?: string | null;
  limit?: number;
  legalAidOnly?: boolean;
  /** `mediator` returns family mediators only; the default returns solicitors (never mediators). */
  providerType?: ProviderType;
  /** Explicit area of law (see LegalAidArea); beats anything inferred from the story. */
  area?: string | null;
  /** Nation already resolved by the caller; used to gate the mediator finder link. */
  nation?: Parameters<typeof coversNation>[1];
  /** Test seams. */
  deps?: { search?: NearbySearchFn; resolveOrigin?: typeof resolveUkOrigin };
}): Promise<SolicitorMatchResult> {
  const search = input.deps?.search ?? typesenseNearbySearch;
  const resolveOrigin = input.deps?.resolveOrigin ?? resolveUkOrigin;
  const providerType: ProviderType = input.providerType === "mediator" ? "mediator" : "solicitor";
  const story = input.story.trim();
  const mode = input.mode || "unsure";
  const locationHint = (input.locationHint || "").trim();
  const limit = Math.min(Math.max(input.limit || 5, 1), 8);
  const legalAidOnly = Boolean(input.legalAidOnly);

  if (providerType === "mediator") {
    return matchMediators({ locationHint, limit, search, resolveOrigin, nation: input.nation });
  }

  if (mode === "local" && !locationHint) {
    return {
      solicitors: [],
      source: "none",
      emptyReason: "need_location",
    };
  }

  const matterType = matterTypeForKind(input.kind);
  const flags = resolveSraSearchFlags({
    matterType,
    query: story.slice(0, 500),
    wantFamily: input.kind === "divorce" ? true : undefined,
    wantHousing: input.kind === "housing" ? true : undefined,
    wantEmployment: input.kind === "employment" ? true : undefined,
    wantConsumer: input.kind === "consumer" ? true : undefined,
    wantDebt: input.kind === "debt" ? true : undefined,
    wantLitigation: input.kind === "neighbour" || input.kind === "general" ? true : undefined,
  });

  if (!hasPracticeRoute(flags) && !locationHint && !legalAidOnly) {
    return { solicitors: [], source: "none", emptyReason: "no_practice_route" };
  }

  // A location was given: geocode it and rank by real distance. Never fall back to "national
  // firms labelled local" — if nothing is close we say how far away the nearest firms are.
  if (locationHint) {
    const origin = await resolveOrigin(locationHint);
    if (!origin) {
      return {
        solicitors: [],
        source: "none",
        emptyReason: "location_not_found",
        locationNotice: `We couldn't find “${locationHint}” as a UK town or postcode. Try a postcode (for example TN1 1AA) or the nearest big town.`,
      };
    }
    const detected = detectLegalAidAreas({ kind: input.kind, story, area: input.area });
    if (legalAidOnly && !detected.areas.length && legalAidLikelyOutOfScope(flags)) {
      return {
        solicitors: [],
        source: "none",
        emptyReason: "legal_aid_out_of_scope",
        locationNotice:
          "Civil legal aid doesn't usually cover employment problems (discrimination is the main exception). Try ACAS, Citizens Advice or a law centre, or untick Legal aid to see solicitors.",
      };
    }
    if (legalAidOnly) {
      try {
        const la = await searchLegalAidSolicitors({ origin, areas: detected.areas, limit, search });
        const fallback = la.basis === "nearest_fallback";
        const solicitors = la.firms.map((f) => {
          const sol = toSolicitorFromNearby(f, input.kind, origin.label, true);
          if (!fallback) {
            return { ...sol, providerType: "solicitor" as const, matchReason: `Legal aid ${areaLabels(la.areas)} provider on the GOV.UK directory, ${formatMiles(f.distanceMiles, f.isLocal)} from ${origin.label}` };
          }
          return { ...sol, providerType: "solicitor" as const, matchReason: `Nearest legal aid provider (not matched to your area of law), ${formatMiles(f.distanceMiles, f.isLocal)} from ${origin.label}` };
        });
        return {
          solicitors,
          source: solicitors.length ? "sra_typesense" : "none",
          providerType,
          matchBasis: solicitors.length ? la.basis : undefined,
          areas: la.areas,
          matchNotice: solicitors.length ? la.basisNotice : undefined,
          emptyReason: solicitors.length ? undefined : "no_matches",
          locationNotice: solicitors.length
            ? locationNotice(la.nearby, origin.label)
            : `We couldn't find a legal aid provider within ${la.nearby.searchedRadiusMiles} miles of ${origin.label}.`,
          searchedNear: solicitors.length
            ? { label: origin.label, localRadiusMiles: 15, nearestMiles: la.nearby.nearestMiles }
            : undefined,
        };
      } catch (e) {
        if (e instanceof NearbySearchUnavailable) {
          return { solicitors: [], source: "none", emptyReason: "unavailable" };
        }
        throw e;
      }
    }
    const practiceAreas = sraPracticeAreasFor(flags, input.kind);
    let nearby;
    try {
      nearby = await findNearbyFirms({
        origin,
        practiceAreas,
        legalAidOnly,
        limit,
        search,
        // Solicitor results never include pure mediation services.
        accept: (f) => !looksLikeMediationService(f.name),
      });
    } catch (e) {
      if (e instanceof NearbySearchUnavailable) {
        return { solicitors: [], source: "none", emptyReason: "unavailable" };
      }
      throw e;
    }
    const solicitors = nearby.firms.map((f) =>
      toSolicitorFromNearby(f, input.kind, origin.label, legalAidOnly),
    );
    return {
      solicitors,
      providerType,
      source: solicitors.length ? "sra_typesense" : "none",
      emptyReason: solicitors.length ? undefined : "no_matches",
      locationNotice: solicitors.length
        ? locationNotice(nearby, origin.label)
        : `We couldn't find a matching firm within ${nearby.searchedRadiusMiles} miles of ${origin.label}.`,
      searchedNear: solicitors.length
        ? { label: origin.label, localRadiusMiles: 15, nearestMiles: nearby.nearestMiles }
        : undefined,
    };
  }

  const minScore = legalAidOnly
    ? 6
    : mode === "reviews" || mode === "online"
      ? 10
      : locationHint
        ? 12
        : 14;

  const pool = await searchSraOrganisationsTypesense({
    flags: { ...flags, query: story.slice(0, 500), matterType },
    limit: Math.min(40, limit * 8),
    minScore,
    legalAidOnly,
  });

  let ranked = pool.filter((h) => !looksLikeMediationService(h.name));

  if (legalAidOnly) {
    ranked.sort(
      (a, b) =>
        Number(Boolean(b.legalAid)) - Number(Boolean(a.legalAid)) ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
  } else if (mode === "online") {
    ranked.sort(
      (a, b) =>
        Number(Boolean(b.website)) - Number(Boolean(a.website)) ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
  } else if (mode === "reviews") {
    ranked.sort(
      (a, b) =>
        Number(Boolean(b.rating)) - Number(Boolean(a.rating)) ||
        (b.reviewCount || 0) - (a.reviewCount || 0) ||
        Number(Boolean(b.website)) - Number(Boolean(a.website)) ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
  } else {
    ranked.sort(
      (a, b) =>
        b.score - a.score ||
        Number(Boolean(b.phone)) - Number(Boolean(a.phone)) ||
        a.name.localeCompare(b.name),
    );
  }

  const solicitors: ActionPlanSolicitor[] = ranked.slice(0, limit).map((h) => {
    const costs = publishedCostsForHit(h, input.kind);
    const reviews =
      h.rating || h.reviewCount
        ? {
            rating: h.rating,
            reviewCount: h.reviewCount,
            summary: h.rating
              ? `Rated ${h.rating.toFixed(1)}${h.reviewCount ? ` from ${h.reviewCount} review${h.reviewCount === 1 ? "" : "s"}` : ""} on Legal Shaman’s index.`
              : h.reviewCount
                ? `${h.reviewCount} review${h.reviewCount === 1 ? "" : "s"} on Legal Shaman’s index.`
                : undefined,
          }
        : null;
    return {
      id: h.sraId.startsWith("sra:") || h.sraId.includes(":") ? h.sraId : `sra:${h.sraId}`,
      name: h.name,
      blurb: matchReasonFor(mode, h),
      url: h.profileUrl || h.website || sraRegisterUrl(h.sraId, h.name),
      phone: h.phone || undefined,
      email: h.email,
      city: h.city || undefined,
      postcode: h.postcode || undefined,
      sraId: h.sraId,
      website: h.website || undefined,
      legalAid: h.legalAid || undefined,
      publishedCosts: costs,
      reviews,
      matchReason: legalAidOnly
        ? "Matched as a legal aid provider / legal-aid flagged firm"
        : mode === "online"
            ? "Matched from the SRA register for online-friendly contact"
            : mode === "reviews"
              ? "Matched from the SRA register — compare reviews on Legal Shaman before instructing"
              : "Matched from the SRA register",
    };
  });

  return {
    solicitors,
    source: solicitors.length ? "sra_typesense" : "none",
    emptyReason: solicitors.length ? undefined : "no_matches",
  };
}

async function matchMediators(args: {
  locationHint: string;
  limit: number;
  search: NearbySearchFn;
  resolveOrigin: typeof resolveUkOrigin;
  nation?: Parameters<typeof coversNation>[1];
}): Promise<SolicitorMatchResult> {
  const directoryLinks = coversNation(FMC_FINDER, args.nation)
    ? [{ name: FMC_FINDER.name, url: FMC_FINDER.url, blurb: FMC_FINDER.blurb }]
    : [];
  const empty = (emptyReason: string, locationNotice?: string): SolicitorMatchResult => ({
    solicitors: [],
    mediators: [],
    providerType: "mediator",
    source: "none",
    emptyReason,
    locationNotice,
    directoryLinks,
  });
  if (!args.locationHint) return empty("need_location");
  const origin = await args.resolveOrigin(args.locationHint);
  if (!origin) {
    return empty(
      "location_not_found",
      `We couldn't find “${args.locationHint}” as a UK town or postcode. Try a postcode (for example TN1 1AA) or the nearest big town.`,
    );
  }
  let found;
  try {
    found = await searchMediators({ origin, limit: args.limit, search: args.search });
  } catch (e) {
    if (e instanceof NearbySearchUnavailable) return empty("unavailable");
    throw e;
  }
  const mediators = found.firms.map((f) => toMediator(f, origin.label));
  return {
    solicitors: [],
    mediators,
    providerType: "mediator",
    source: mediators.length ? "sra_typesense" : "none",
    emptyReason: mediators.length ? undefined : "no_matches",
    locationNotice: mediators.length
      ? locationNotice(found.nearby, origin.label)?.replace(/matching firm/g, "mediator")
      : `We couldn't find a family mediator within ${found.nearby.searchedRadiusMiles} miles of ${origin.label}.`,
    searchedNear: mediators.length
      ? { label: origin.label, localRadiusMiles: 15, nearestMiles: found.nearby.nearestMiles }
      : undefined,
    directoryLinks,
  };
}
