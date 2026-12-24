/**
 * Load the verified Direct Access barrister snapshot.
 * Prefer JSON under web/data/ (same pattern as legal-aid-listings.json).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type {
  DirectAccessBarrister,
  DirectAccessChambers,
  DirectAccessDataset,
  DirectAccessListing,
} from "@/lib/direct-access/types";

let cached: DirectAccessDataset | null = null;
let chambersById: Map<string, DirectAccessChambers> | null = null;
let townsCache: string[] | null = null;

function loadFromDisk(): DirectAccessDataset {
  const path = join(process.cwd(), "data", "direct-access-barristers.json");
  const raw = readFileSync(path, "utf8");
  return JSON.parse(raw) as DirectAccessDataset;
}

export function getDirectAccessDataset(): DirectAccessDataset {
  if (!cached) cached = loadFromDisk();
  return cached;
}

export function getDirectAccessChambersById(): Map<string, DirectAccessChambers> {
  if (!chambersById) {
    chambersById = new Map(
      getDirectAccessDataset().chambers.map((c) => [c.id, c]),
    );
  }
  return chambersById;
}

export function getDirectAccessBarristers(): DirectAccessBarrister[] {
  return getDirectAccessDataset().barristers;
}

export function getDirectAccessAreas(): string[] {
  return getDirectAccessDataset().areasOfPractice;
}

export function getDirectAccessTowns(): string[] {
  if (!townsCache) {
    const towns = new Set<string>();
    for (const b of getDirectAccessBarristers()) {
      const t = (b.town || "").trim();
      if (t) towns.add(t);
    }
    townsCache = [...towns].sort((a, b) => a.localeCompare(b));
  }
  return townsCache;
}

export function listingForBarrister(
  barrister: DirectAccessBarrister,
): DirectAccessListing | null {
  const chambers = getDirectAccessChambersById().get(barrister.chambersId);
  if (!chambers) return null;
  return { ...barrister, chambers };
}

/** Test helper: clear module caches between tests. */
export function __resetDirectAccessDatasetCacheForTests(): void {
  cached = null;
  chambersById = null;
  townsCache = null;
}
