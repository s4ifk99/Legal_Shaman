/**
 * Match Direct Access barristers by BSB practice area + location.
 * Used by Matching Help and Ask the Shaman recommend-barristers.
 */
import type { MatterType } from "@/lib/coherence/types";
import type { DisputeKind } from "@/lib/cases/dispute-context";
import {
  getDirectAccessBarristers,
  listingForBarrister,
} from "@/lib/direct-access/dataset";
import {
  barristerMatchesAreas,
  bsbAreasForDisputeKind,
  bsbAreasForFlags,
  bsbAreasForMatter,
} from "@/lib/direct-access/practice-areas";
import type { DirectAccessHit, DirectAccessListing } from "@/lib/direct-access/types";
import type { PracticeFlags } from "@/lib/solicitors/practice-areas";

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function locationScore(listing: DirectAccessListing, locationHint: string): number {
  const loc = norm(locationHint);
  if (!loc) return 0;
  const town = norm(listing.town || "");
  const chambersTown = norm(listing.chambers.town || "");
  const postcode = norm(listing.postcode || "").replace(/\s+/g, "");
  const locPc = loc.replace(/\s+/g, "");
  let score = 0;
  if (town && (town === loc || town.includes(loc) || loc.includes(town))) score += 12;
  else if (
    chambersTown &&
    (chambersTown === loc || chambersTown.includes(loc) || loc.includes(chambersTown))
  ) {
    score += 8;
  }
  if (postcode && locPc && (postcode.startsWith(locPc) || locPc.startsWith(postcode.slice(0, 4)))) {
    score += 10;
  }
  return score;
}

function contactUrl(listing: DirectAccessListing): string | undefined {
  return (
    listing.chambers.publicAccessUrl ||
    listing.chambers.contactUrl ||
    listing.chambers.website ||
    undefined
  );
}

function toHit(listing: DirectAccessListing, score: number, reason: string): DirectAccessHit {
  const areas = listing.areasOfPractice.slice(0, 4).join(", ");
  const loc = [listing.town, listing.postcode].filter(Boolean).join(" ");
  const litigation = listing.conductOfLitigation
    ? " Authorised to conduct litigation."
    : "";
  return {
    id: listing.id,
    title: listing.name,
    type: "Direct Access barrister",
    blurb: `${reason}. Areas: ${areas || "see chambers site"}.${litigation}${
      loc ? ` Based around ${loc}.` : ""
    } Paid help via Direct Access (Public Access); pair with free advice first.`,
    url: contactUrl(listing),
    phone: listing.phone || listing.chambers.phone || undefined,
    email: listing.chambers.email || undefined,
    city: listing.town || listing.chambers.town || undefined,
    postcode: listing.postcode || listing.chambers.postcode || undefined,
    score,
    areasOfPractice: listing.areasOfPractice,
    conductOfLitigation: listing.conductOfLitigation,
    dateOfCall: listing.dateOfCall,
    chambersName: listing.chambersName,
    chambersWebsite: listing.chambers.website,
    publicAccessUrl: listing.chambers.publicAccessUrl,
    contactUrl: listing.chambers.contactUrl,
  };
}

export type MatchDirectAccessInput = {
  matterType?: MatterType | null;
  kind?: DisputeKind | null;
  flags?: PracticeFlags | null;
  locationHint?: string | null;
  /** Prefer barristers authorised to conduct litigation. */
  preferConductOfLitigation?: boolean;
  limit?: number;
  /** Explicit BSB area filter (directory deep-link / API). */
  areas?: string[] | null;
};

/**
 * Score and return Direct Access barristers for a matter + optional location.
 * Always returns paid Direct Access options. Callers must keep free advice paired.
 */
export function matchDirectAccessBarristers(
  input: MatchDirectAccessInput,
  limit = 5,
): DirectAccessHit[] {
  const cap = Math.min(Math.max(limit || 5, 1), 20);
  const locationHint = (input.locationHint || "").trim();
  const wanted =
    (input.areas && input.areas.length
      ? input.areas
      : input.flags
        ? bsbAreasForFlags(input.flags, input.kind)
        : input.kind
          ? bsbAreasForDisputeKind(input.kind)
          : input.matterType
            ? bsbAreasForMatter(input.matterType)
            : []) || [];

  const hits: Array<{ listing: DirectAccessListing; score: number; reason: string }> = [];

  for (const barrister of getDirectAccessBarristers()) {
    const listing = listingForBarrister(barrister);
    if (!listing) continue;
    if (wanted.length && !barristerMatchesAreas(listing.areasOfPractice, wanted)) continue;

    let score = 20;
    let reason = "Matched on Direct Access practice area";
    const locPts = locationScore(listing, locationHint);
    if (locationHint) {
      if (!locPts) continue; // when a location is given, require a place signal
      score += locPts;
      reason = "Matched on practice area and location";
    }
    if (listing.conductOfLitigation) {
      score += input.preferConductOfLitigation ? 6 : 2;
    }
    if (listing.chambers.email || listing.chambers.publicAccessUrl) score += 2;
    if (listing.chambers.verificationStatus === "verified") score += 1;

    hits.push({ listing, score, reason });
  }

  // If location filtered everyone out, fall back to area-only (with notice in blurb).
  if (!hits.length && locationHint && wanted.length) {
    for (const barrister of getDirectAccessBarristers()) {
      const listing = listingForBarrister(barrister);
      if (!listing) continue;
      if (!barristerMatchesAreas(listing.areasOfPractice, wanted)) continue;
      let score = 15;
      if (listing.conductOfLitigation) score += 2;
      hits.push({
        listing,
        score,
        reason: "Matched on practice area (no local chambers hit for that place yet)",
      });
    }
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      (b.listing.conductOfLitigation ? 1 : 0) - (a.listing.conductOfLitigation ? 1 : 0) ||
      a.listing.name.localeCompare(b.listing.name),
  );

  return hits.slice(0, cap).map((h) => toHit(h.listing, h.score, h.reason));
}
