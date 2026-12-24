/**
 * Load the Notaries Public snapshot.
 * Prefer JSON under web/data/ (same pattern as direct-access-barristers.json).
 * An empty seed is valid: the directory page signposts official registers until
 * the Faculty Office practising-notaries spreadsheet is imported.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { NOTARY_PUBLIC_SERVICES } from "@/lib/notaries-public/services";
import type {
  NotariesPublicDataset,
  NotaryPublicListing,
} from "@/lib/notaries-public/types";

const EMPTY_DATASET: NotariesPublicDataset = {
  source: "Awaiting Faculty Office practising-notaries spreadsheet",
  generatedAt: null,
  status: "awaiting_faculty_office_spreadsheet",
  notariesCount: 0,
  notaries: [],
  services: NOTARY_PUBLIC_SERVICES.map((s) => s.id),
};

let cached: NotariesPublicDataset | null = null;
let townsCache: string[] | null = null;

function datasetPath(): string {
  return join(process.cwd(), "data", "notaries-public.json");
}

function loadFromDisk(): NotariesPublicDataset {
  const path = datasetPath();
  if (!existsSync(path)) return { ...EMPTY_DATASET, notaries: [] };
  const raw = readFileSync(path, "utf8");
  const parsed = JSON.parse(raw) as NotariesPublicDataset;
  const notaries = Array.isArray(parsed.notaries) ? parsed.notaries : [];
  const services =
    Array.isArray(parsed.services) && parsed.services.length
      ? parsed.services
      : NOTARY_PUBLIC_SERVICES.map((s) => s.id);
  return {
    source: parsed.source || EMPTY_DATASET.source,
    generatedAt: parsed.generatedAt ?? null,
    status: parsed.status || EMPTY_DATASET.status,
    notariesCount: typeof parsed.notariesCount === "number" ? parsed.notariesCount : notaries.length,
    notaries,
    services,
  };
}

export function getNotariesPublicDataset(): NotariesPublicDataset {
  if (!cached) cached = loadFromDisk();
  return cached;
}

export function getNotariesPublicListings(): NotaryPublicListing[] {
  return getNotariesPublicDataset().notaries;
}

export function getNotariesPublicServices(): string[] {
  return getNotariesPublicDataset().services;
}

export function getNotariesPublicTowns(): string[] {
  if (!townsCache) {
    const towns = new Set<string>();
    for (const n of getNotariesPublicListings()) {
      const t = (n.town || "").trim();
      if (t) towns.add(t);
    }
    townsCache = [...towns].sort((a, b) => a.localeCompare(b));
  }
  return townsCache;
}

export function hasLocalNotariesPublicListings(): boolean {
  return getNotariesPublicListings().length > 0;
}

/** Test helper: clear module caches between tests. */
export function __resetNotariesPublicDatasetCacheForTests(): void {
  cached = null;
  townsCache = null;
}

/** Test helper: inject a dataset without touching disk. */
export function __setNotariesPublicDatasetForTests(dataset: NotariesPublicDataset): void {
  cached = dataset;
  townsCache = null;
}
