/**
 * Match active organic referral partners from stored partner records.
 * Pure matching over data (practice areas + locations); no hand-written firm lists.
 */
import type { MatterType, SessionState } from "@/lib/coherence/types";
import { asStringArray, partnerIsActive } from "@/lib/organic-partners/rules";

export type OrganicPartnerRecord = {
  id: string;
  firmName: string;
  website: string | null;
  phone: string | null;
  blurb: string | null;
  practiceAreas: unknown;
  locationsCovered: unknown;
  status: string;
  endsAt: Date | null;
};

export type OrganicPartnerHit = {
  id: string;
  title: string;
  type: string;
  blurb: string;
  url?: string;
  phone?: string;
  score: number;
  practiceAreas: string[];
  locationsCovered: string[];
  /** Tracked referral path (increments click count). */
  referralPath: string;
};

function norm(s: string): string {
  return s.trim().toLowerCase();
}

function locationMatches(
  covered: string[],
  locationHint: string,
  locationNation: string | undefined,
): boolean {
  if (covered.length === 0) return true; // national / unspecified coverage
  const hint = norm(locationHint || "");
  const nation = norm(locationNation || "");
  if (!hint && !nation) return true; // no client location yet: still eligible
  for (const raw of covered) {
    const c = norm(raw);
    if (!c) continue;
    if (nation && (c === nation || c.includes(nation) || nation.includes(c))) return true;
    if (hint && (hint.includes(c) || c.includes(hint))) return true;
    // Common nation aliases
    if (nation === "england" && /\bengland\b|england and wales|\bew\b/.test(c)) return true;
    if (nation === "wales" && /\bwales\b/.test(c)) return true;
    if (nation === "scotland" && /\bscotland\b/.test(c)) return true;
    if (nation === "northern_ireland" && /northern ireland|\bni\b/.test(c)) return true;
  }
  return false;
}

function practiceMatches(areas: string[], matterType: MatterType): boolean {
  if (areas.length === 0) return true;
  const set = new Set(areas.map(norm));
  if (set.has(norm(matterType))) return true;
  if (matterType === "unknown" || matterType === "other") return set.has("other") || areas.length > 0;
  return false;
}

/**
 * Score and filter partner records for a session.
 * Higher score: exact matter + location hit.
 */
export function matchOrganicPartnersFromRecords(
  records: OrganicPartnerRecord[],
  session: Pick<SessionState, "matterType" | "locationHint" | "locationNation">,
  limit = 5,
  now: Date = new Date(),
): OrganicPartnerHit[] {
  const hits: OrganicPartnerHit[] = [];
  for (const p of records) {
    if (!partnerIsActive(p.status, p.endsAt, now)) continue;
    const practiceAreas = asStringArray(p.practiceAreas);
    const locationsCovered = asStringArray(p.locationsCovered);
    if (!practiceMatches(practiceAreas, session.matterType)) continue;
    if (!locationMatches(locationsCovered, session.locationHint || "", session.locationNation)) {
      continue;
    }

    let score = 20;
    if (practiceAreas.map(norm).includes(norm(session.matterType))) score += 10;
    if (session.locationHint && locationsCovered.length > 0) score += 5;

    const referralPath = `/api/organic-partners/r/${encodeURIComponent(p.id)}`;
    hits.push({
      id: `organic-partner:${p.id}`,
      title: p.firmName,
      type: "Organic referral partner",
      blurb:
        (p.blurb?.trim() ||
          `${p.firmName} is an organic referral partner of Legal Shaman for matching practice areas and locations. Signposting only — not a recommendation.`) +
        " Label: organic referral partner.",
      url: referralPath,
      phone: p.phone || undefined,
      score,
      practiceAreas,
      locationsCovered,
      referralPath,
    });
  }

  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}
