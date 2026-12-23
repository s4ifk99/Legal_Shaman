import {
  getDirectAccessAreas,
  getDirectAccessBarristers,
  getDirectAccessDataset,
  getDirectAccessTowns,
  listingForBarrister,
} from "@/lib/direct-access/dataset";
import type {
  DirectAccessListing,
  DirectAccessSearchFilters,
  DirectAccessSearchResult,
} from "@/lib/direct-access/types";

const DEFAULT_PAGE_SIZE = 24;

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function postcodePrefix(value: string): string {
  return norm(value).replace(/\s+/g, "");
}

function matchesQuery(listing: DirectAccessListing, q: string): boolean {
  const tokens = norm(q)
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length) return true;
  const hay = norm(
    [
      listing.name,
      listing.forenames,
      listing.surname,
      listing.chambersName,
      listing.town,
      listing.postcode,
      listing.areasOfPractice.join(" "),
      listing.chambers.email,
    ]
      .filter(Boolean)
      .join(" "),
  );
  return tokens.every((t) => hay.includes(t));
}

function matchesLocation(listing: DirectAccessListing, location: string): boolean {
  const loc = norm(location);
  if (!loc) return true;
  const town = norm(listing.town || "");
  const postcode = postcodePrefix(listing.postcode || "");
  const locPc = postcodePrefix(loc);
  if (town && (town.includes(loc) || loc.includes(town))) return true;
  if (postcode && locPc && (postcode.startsWith(locPc) || locPc.startsWith(postcode.slice(0, 4)))) {
    return true;
  }
  const chambersTown = norm(listing.chambers.town || "");
  if (chambersTown && (chambersTown.includes(loc) || loc.includes(chambersTown))) return true;
  return false;
}

function matchesArea(listing: DirectAccessListing, area: string): boolean {
  const want = norm(area);
  if (!want) return true;
  return listing.areasOfPractice.some((a) => norm(a) === want);
}

/**
 * Filter and paginate Direct Access barristers for the directory page.
 * Pure in-memory over the versioned JSON snapshot (~4k rows).
 */
export function searchDirectAccessBarristers(
  filters: DirectAccessSearchFilters = {},
): DirectAccessSearchResult {
  const dataset = getDirectAccessDataset();
  const q = (filters.q || "").trim();
  const area = (filters.area || "").trim();
  const location = (filters.location || "").trim();
  const conduct =
    filters.conductOfLitigation === true
      ? true
      : filters.conductOfLitigation === false
        ? false
        : null;
  const pageSize = Math.min(
    Math.max(filters.pageSize || DEFAULT_PAGE_SIZE, 1),
    100,
  );
  const pageRaw = filters.page || 1;

  const matched: DirectAccessListing[] = [];
  for (const barrister of getDirectAccessBarristers()) {
    const listing = listingForBarrister(barrister);
    if (!listing) continue;
    if (q && !matchesQuery(listing, q)) continue;
    if (area && !matchesArea(listing, area)) continue;
    if (location && !matchesLocation(listing, location)) continue;
    if (conduct === true && !listing.conductOfLitigation) continue;
    if (conduct === false && listing.conductOfLitigation) continue;
    matched.push(listing);
  }

  matched.sort((a, b) => {
    const surname = (a.surname || a.name).localeCompare(b.surname || b.name);
    if (surname) return surname;
    return a.name.localeCompare(b.name);
  });

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(pageRaw) || 1), totalPages);
  const start = (page - 1) * pageSize;
  const items = matched.slice(start, start + pageSize);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages,
    areasOfPractice: getDirectAccessAreas(),
    towns: getDirectAccessTowns(),
    meta: {
      source: dataset.source,
      generatedAt: dataset.generatedAt,
      chambersCount: dataset.chambersCount,
      barristersCount: dataset.barristersCount,
    },
  };
}
