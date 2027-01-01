import {
  getNotariesPublicDataset,
  getNotariesPublicListings,
  getNotariesPublicServices,
  getNotariesPublicTowns,
  hasLocalNotariesPublicListings,
} from "@/lib/notaries-public/dataset";
import { parseNotaryPublicService } from "@/lib/notaries-public/services";
import type {
  NotariesPublicSearchFilters,
  NotariesPublicSearchResult,
  NotaryPublicListing,
} from "@/lib/notaries-public/types";

const DEFAULT_PAGE_SIZE = 24;

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function postcodePrefix(value: string): string {
  return norm(value).replace(/\s+/g, "");
}

function matchesQuery(listing: NotaryPublicListing, q: string): boolean {
  const tokens = norm(q)
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length) return true;
  const hay = norm(
    [
      listing.name,
      listing.practiceName,
      listing.town,
      listing.postcode,
      listing.email,
      listing.services.join(" "),
      listing.notes,
    ]
      .filter(Boolean)
      .join(" "),
  );
  return tokens.every((t) => hay.includes(t));
}

function matchesLocation(listing: NotaryPublicListing, location: string): boolean {
  const loc = norm(location);
  if (!loc) return true;
  const town = norm(listing.town || "");
  const postcode = postcodePrefix(listing.postcode || "");
  const locPc = postcodePrefix(loc);
  if (town && (town.includes(loc) || loc.includes(town))) return true;
  if (postcode && locPc && (postcode.startsWith(locPc) || locPc.startsWith(postcode.slice(0, 4)))) {
    return true;
  }
  return false;
}

function matchesService(listing: NotaryPublicListing, service: string): boolean {
  const want = parseNotaryPublicService(service) || norm(service);
  if (!want) return true;
  return listing.services.some((s) => norm(s) === want || norm(s).includes(want));
}

/**
 * Filter and paginate Notaries Public listings for the directory page.
 * Pure in-memory over the versioned JSON snapshot (empty until Faculty Office import).
 */
export function searchNotariesPublic(
  filters: NotariesPublicSearchFilters = {},
): NotariesPublicSearchResult {
  const dataset = getNotariesPublicDataset();
  const q = (filters.q || "").trim();
  const service = (filters.service || "").trim();
  const location = (filters.location || "").trim();
  const pageSize = Math.min(Math.max(filters.pageSize || DEFAULT_PAGE_SIZE, 1), 100);
  const pageRaw = filters.page || 1;

  const matched: NotaryPublicListing[] = [];
  for (const listing of getNotariesPublicListings()) {
    if (q && !matchesQuery(listing, q)) continue;
    if (service && !matchesService(listing, service)) continue;
    if (location && !matchesLocation(listing, location)) continue;
    matched.push(listing);
  }

  matched.sort((a, b) => {
    const name = a.name.localeCompare(b.name);
    if (name) return name;
    return (a.town || "").localeCompare(b.town || "");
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
    services: getNotariesPublicServices(),
    towns: getNotariesPublicTowns(),
    hasLocalListings: hasLocalNotariesPublicListings(),
    meta: {
      source: dataset.source,
      generatedAt: dataset.generatedAt,
      status: dataset.status,
      notariesCount: dataset.notariesCount,
    },
  };
}
