/**
 * Distance-ranked firm search.
 *
 * Given an origin (lat/lng) and the practice areas that matter, widen a radius ladder until we
 * have enough admissible firms, rank by real distance, and report honestly how far away they
 * are. A firm is only called "local" when it is within LOCAL_RADIUS_MILES.
 *
 * The Typesense call is injected (`search`) so this module is unit-testable and shared by
 * the case-results matcher and any other results route (e.g. PR #122's /api/providers).
 */
import { distanceMiles } from "@/lib/search/location";
import {
  dedupeBy,
  firmDedupeKey,
  isAdmissibleSraFirm,
  normaliseFirmName,
  type RawDoc,
} from "@/lib/solicitors/admissibility";

/** A firm within this many miles is "local". Beyond it we say how far away it is. */
export const LOCAL_RADIUS_MILES = 15;
/** Widening ladder (miles). */
export const RADIUS_LADDER_MILES = [10, 25, 50, 100, 200] as const;

export type NearbyFirm = {
  doc: RawDoc;
  id: string;
  sraId: string;
  name: string;
  city: string;
  postcode: string;
  phone: string;
  website: string;
  email?: string;
  profileUrl: string;
  workArea: string;
  legalAid: boolean;
  rating?: number;
  reviewCount?: number;
  fundingCapabilities: string[];
  lat: number;
  lng: number;
  distanceMiles: number;
  isLocal: boolean;
};

export type NearbySearchFn = (args: {
  lat: number;
  lng: number;
  radiusMiles: number;
  practiceAreas: string[];
  legalAidOnly: boolean;
  perPage: number;
  /** Directory category slugs to require (any of), e.g. `immigration-asylum`. Legal-aid rows only. */
  categories?: string[];
  /** Category slugs to leave out, e.g. `family-mediation` for solicitor results. */
  excludeCategories?: string[];
  /** Match this word in the firm name (prefix, no typos) instead of `*`. Used for mediators. */
  titleQuery?: string;
}) => Promise<RawDoc[]>;

function tick(v: string): string {
  return `\`${v.replace(/\\/g, "\\\\").replace(/`/g, "\\`")}\``;
}

/** Typesense filter_by for a geo + practice-area query. */
export function buildNearbyFilter(args: {
  lat: number;
  lng: number;
  radiusMiles: number;
  practiceAreas: string[];
  legalAidOnly: boolean;
  categories?: string[];
  excludeCategories?: string[];
}): string {
  const parts = [
    args.legalAidOnly
      ? `legalAid:=true && entityType:=[${tick("legal_aid_provider")},${tick("law_centre")}]`
      : `entityType:=${tick("sra_organisation")}`,
    `locationPoint:(${args.lat.toFixed(5)}, ${args.lng.toFixed(5)}, ${args.radiusMiles} mi)`,
  ];
  if (args.practiceAreas.length) {
    parts.push(`practiceAreas:=[${args.practiceAreas.map(tick).join(",")}]`);
  }
  if (args.categories?.length) {
    parts.push(`categories:=[${args.categories.map(tick).join(",")}]`);
  }
  if (args.excludeCategories?.length) {
    parts.push(`categories:!=[${args.excludeCategories.map(tick).join(",")}]`);
  }
  return parts.join(" && ");
}

function num(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function docPoint(doc: RawDoc): { lat: number; lng: number } | null {
  const p = doc.locationPoint;
  if (Array.isArray(p) && p.length >= 2) {
    const lat = Number(p[0]);
    const lng = Number(p[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) return { lat, lng };
  }
  return null;
}

function toFirm(doc: RawDoc, origin: { lat: number; lng: number }): NearbyFirm | null {
  const pt = docPoint(doc);
  if (!pt) return null;
  const d = distanceMiles(origin, pt);
  const areas = Array.isArray(doc.practiceAreas) ? (doc.practiceAreas as unknown[]).map(String) : [];
  const sraId = String(doc.sraId || doc.exactSraId || "").trim();
  const id = String(doc.id || sraId);
  return {
    doc,
    id,
    sraId,
    name: String(doc.title || doc.displayName || "").trim(),
    city: String(doc.city || ""),
    postcode: String(doc.postcode || doc.exactPostcode || ""),
    phone: String(doc.phone || "").trim(),
    website: String(doc.website || "").trim(),
    email: String(doc.email || "").trim() || undefined,
    profileUrl: String(doc.profileUrl || doc.contactPageUrl || ""),
    workArea: areas.join(", "),
    legalAid: doc.legalAid === true,
    rating: num(doc.rating),
    reviewCount: num(doc.reviewCount),
    fundingCapabilities: Array.isArray(doc.fundingCapabilities) ? (doc.fundingCapabilities as unknown[]).map(String) : [],
    lat: pt.lat,
    lng: pt.lng,
    distanceMiles: d,
    isLocal: d <= LOCAL_RADIUS_MILES,
  };
}

/** Legal-aid directory rows are one per (provider × category): merge them into one provider. */
function mergeLegalAidRows(rows: NearbyFirm[]): NearbyFirm[] {
  const byKey = new Map<string, NearbyFirm>();
  for (const r of rows) {
    const key = firmDedupeKey(r.name, r.postcode) + "|" + r.postcode.toUpperCase().replace(/\s+/g, "");
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...r });
      continue;
    }
    const areas = new Set([...prev.workArea.split(", "), ...r.workArea.split(", ")].filter(Boolean));
    prev.workArea = [...areas].join(", ");
    prev.phone ||= r.phone;
    prev.website ||= r.website;
    prev.email ||= r.email;
    if (r.distanceMiles < prev.distanceMiles) prev.distanceMiles = r.distanceMiles;
  }
  return [...byKey.values()];
}

function qualityRank(f: NearbyFirm): number {
  return (f.phone ? 2 : 0) + (f.website ? 1 : 0) + (f.rating ? 1 : 0);
}

/** Admissible + deduped + sorted nearest-first. Exported for tests. */
export function refineCandidates(
  docs: RawDoc[],
  origin: { lat: number; lng: number },
  legalAidOnly: boolean,
): NearbyFirm[] {
  const firms: NearbyFirm[] = [];
  for (const doc of docs) {
    if (!legalAidOnly && !isAdmissibleSraFirm(doc)) continue;
    const f = toFirm(doc, origin);
    if (!f || !f.name) continue;
    firms.push(f);
  }
  const merged = legalAidOnly ? mergeLegalAidRows(firms) : firms;
  merged.sort(
    (a, b) =>
      Math.round(a.distanceMiles * 10) - Math.round(b.distanceMiles * 10) ||
      qualityRank(b) - qualityRank(a) ||
      a.name.localeCompare(b.name),
  );
  // Same firm listed under two SRA numbers / name variants → keep the nearest, best-contactable one.
  return dedupeBy(merged, (f) => [
    f.sraId ? `sra:${f.sraId}` : "",
    firmDedupeKey(f.name, f.postcode),
    f.phone ? `ph:${normaliseFirmName(f.name)}|${f.phone.replace(/\D/g, "")}` : "",
  ]);
}

export type NearbyResult = {
  firms: NearbyFirm[];
  /** Distance of the closest returned firm, miles. */
  nearestMiles: number | null;
  /** How many of the returned firms are within LOCAL_RADIUS_MILES. */
  localCount: number;
  /** Largest radius we had to search. */
  searchedRadiusMiles: number;
};

export async function findNearbyFirms(args: {
  origin: { lat: number; lng: number };
  practiceAreas: string[];
  legalAidOnly: boolean;
  limit: number;
  offset?: number;
  search: NearbySearchFn;
  ladder?: readonly number[];
  categories?: string[];
  excludeCategories?: string[];
  titleQuery?: string;
  /** Extra per-firm gate applied after de-duplication (e.g. "is a mediation service"). */
  accept?: (f: NearbyFirm) => boolean;
}): Promise<NearbyResult> {
  const ladder = args.ladder ?? RADIUS_LADDER_MILES;
  const want = (args.offset ?? 0) + args.limit;
  let refined: NearbyFirm[] = [];
  let searched = ladder[0];
  for (const radiusMiles of ladder) {
    searched = radiusMiles;
    const docs = await args.search({
      lat: args.origin.lat,
      lng: args.origin.lng,
      radiusMiles,
      practiceAreas: args.practiceAreas,
      legalAidOnly: args.legalAidOnly,
      perPage: 100,
      categories: args.categories,
      excludeCategories: args.excludeCategories,
      titleQuery: args.titleQuery,
    });
    refined = refineCandidates(docs, args.origin, args.legalAidOnly);
    if (args.accept) refined = refined.filter(args.accept);
    if (refined.length >= want) break;
  }
  const firms = refined.slice(args.offset ?? 0, want);
  return {
    firms,
    nearestMiles: firms.length ? firms[0].distanceMiles : null,
    localCount: firms.filter((f) => f.isLocal).length,
    searchedRadiusMiles: searched,
  };
}

function miles(n: number, local?: boolean): string {
  if (n < 0.1) return "under 0.1 miles";
  let v: string;
  if (n < 9.95) v = (Math.round(n * 10) / 10).toFixed(1);
  else {
    let r = Math.round(n);
    // Never show "15 miles" next to "Not local" (or "16" next to "Local"): keep the number consistent with the label.
    if (local === false && r <= LOCAL_RADIUS_MILES) r = LOCAL_RADIUS_MILES + 1;
    if (local === true && r > LOCAL_RADIUS_MILES) r = LOCAL_RADIUS_MILES;
    v = String(r);
  }
  return `${v} mile${v === "1.0" ? "" : "s"}`;
}
export { miles as formatMiles };

/** Per-firm line: only "Local match" when it really is. */
export function distanceBlurb(
  f: Pick<NearbyFirm, "distanceMiles" | "isLocal" | "postcode">,
  originLabel: string,
): string {
  const where = f.postcode ? ` (${f.postcode})` : "";
  const d = miles(f.distanceMiles, f.isLocal);
  return f.isLocal
    ? `Local match — ${d} from ${originLabel}${where}`
    : `Not local — ${d} from ${originLabel}${where}`;
}

/** One plain sentence for the top of the list. */
export function locationNotice(result: NearbyResult, originLabel: string): string | undefined {
  if (!result.firms.length) return undefined;
  const nearest = result.nearestMiles ?? 0;
  if (result.localCount === 0) {
    return `We couldn't find a matching firm within ${LOCAL_RADIUS_MILES} miles of ${originLabel}. The nearest we found ${
      result.firms.length === 1 ? "is" : "are"
    } about ${miles(nearest, nearest <= LOCAL_RADIUS_MILES)} away, listed nearest first.`;
  }
  if (result.localCount < result.firms.length) {
    return `Only ${result.localCount} matching firm${result.localCount === 1 ? " is" : "s are"} within ${LOCAL_RADIUS_MILES} miles of ${originLabel}; the others are further away. Nearest first.`;
  }
  return `Nearest first — all within ${LOCAL_RADIUS_MILES} miles of ${originLabel}.`;
}
