/**
 * Postcode-district routing for Dorset Council vs BCP (Bournemouth, Christchurch and Poole).
 *
 * District → main local authority drawn from ONS-style district summaries and
 * Wikipedia BH postcode area coverage (cross-checked against clearpostcode /
 * housingexplorer district tables). Districts that span Dorset and BCP are
 * marked ambiguous so the UI can surface both carer services.
 *
 * Sources consulted 29 December 2026:
 * - ONS FOI postcode area / local authority counts (BH and DT span Dorset + BCP)
 * - https://en.wikipedia.org/wiki/BH_postcode_area
 * - https://clearpostcode.co.uk/postcodes/bh
 */

export type CarersRegion = "national" | "dorset" | "bcp" | "both";

/** Districts that are predominantly Dorset Council. */
export const DORSET_DISTRICTS = new Set([
  "DT1",
  "DT2",
  "DT3",
  "DT4",
  "DT5",
  "DT6",
  "DT7",
  "DT8",
  "DT9",
  "DT10",
  "DT11",
  "BH19", // Swanage
  "BH20", // Wareham
  "BH22", // Ferndown / West Moors
  "BH31", // Verwood
  "SP7", // Shaftesbury
  "SP8", // Gillingham
]);

/** Districts that are predominantly BCP Council. */
export const BCP_DISTRICTS = new Set([
  "BH1",
  "BH2",
  "BH3",
  "BH4",
  "BH5",
  "BH6",
  "BH7",
  "BH8",
  "BH9",
  "BH10",
  "BH11",
  "BH12",
  "BH14",
  "BH17",
  "BH18",
  "BH23", // Christchurch (mainly BCP; small New Forest fringe)
]);

/**
 * Districts that contain meaningful postcodes in both Dorset Council and BCP
 * (or Dorset + another neighbour where carers should see both Dorset and BCP doors).
 */
export const AMBIGUOUS_DORSET_BCP_DISTRICTS = new Set([
  "BH13", // Canford Cliffs / Sandbanks fringe
  "BH15", // Poole harbour fringe into Dorset
  "BH16", // Upton / Lytchett (Dorset) with BCP fringe
  "BH21", // Wimborne / Corfe Mullen (Dorset) with BCP Merley fringe
  "BH24", // Ringwood / St Leonards (New Forest + Dorset fringe)
]);

/** Dorset Council area town names (not BCP). */
export const DORSET_TOWNS = [
  "dorchester",
  "weymouth",
  "bridport",
  "wareham",
  "swanage",
  "sherborne",
  "blandford",
  "blandford forum",
  "shaftesbury",
  "wimborne",
  "wimborne minster",
  "ferndown",
  "gillingham",
  "lyme regis",
  "portland",
  "isle of portland",
  "verwood",
  "west moors",
  "beaminster",
  "sturminster newton",
  "sturminster",
  "corfe castle",
  "bere regis",
  "lychett minster",
  "lychett matravers",
  "upton",
  "wool",
  "bovington",
  "portland bill",
  "charmouth",
  "burton bradstock",
  "cerne abbas",
  "puddletown",
  "moreton",
  "crossways",
  "poundbury",
] as const;

/** BCP town / suburb names. */
export const BCP_TOWNS = [
  "bournemouth",
  "poole",
  "christchurch",
  "bcp",
  "broadstone",
  "highcliffe",
  "sandbanks",
  "parkstone",
  "canford cliffs",
  "canford heath",
  "hamworthy",
  "boscombe",
  "southbourne",
  "westbourne",
  "winton",
  "kinson",
  "creekmoor",
  "lilliput",
  "branksome",
  "iford",
  "burton",
  "hurn",
] as const;

/** Extract outward postcode district, e.g. "BH20 4RA" → "BH20", "dt1" → "DT1". */
export function extractPostcodeDistrict(text: string): string | null {
  const m = text
    .trim()
    .toUpperCase()
    .match(/\b([A-Z]{1,2}\d{1,2}[A-Z]?)\b/);
  return m?.[1] ?? null;
}

function townMatch(location: string, towns: readonly string[]): boolean {
  const norm = location.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!norm) return false;
  return towns.some((town) => {
    const re = new RegExp(`(?:^|\\s)${town.replace(/\s+/g, "\\s+")}(?:\\s|$)`, "i");
    return re.test(norm);
  });
}

/**
 * Detect carers region from an explicit ?region= param and/or free-text location.
 * Explicit region=dorset|bcp|both wins. Otherwise towns, then postcode district.
 */
export function detectCarersRegion(input: {
  region?: string | null;
  location?: string | null;
}): CarersRegion {
  const region = (input.region || "").trim().toLowerCase();
  if (region === "dorset") return "dorset";
  if (region === "bcp" || region === "bournemouth" || region === "poole" || region === "christchurch") {
    return "bcp";
  }
  if (region === "both" || region === "ambiguous") return "both";

  const location = (input.location || "").trim();
  if (!location) return "national";

  // Town names before postcodes so "Wimborne BH21" is still Dorset-leaning via town,
  // while bare BH21 stays ambiguous.
  if (townMatch(location, BCP_TOWNS)) return "bcp";
  if (townMatch(location, DORSET_TOWNS)) return "dorset";
  if (/\bdorset\b/i.test(location)) return "dorset";

  const district = extractPostcodeDistrict(location);
  if (!district) return "national";

  if (AMBIGUOUS_DORSET_BCP_DISTRICTS.has(district)) return "both";
  if (DORSET_DISTRICTS.has(district)) return "dorset";
  if (BCP_DISTRICTS.has(district)) return "bcp";
  // Remaining DT* are Dorset; remaining BH* without mapping stay national (e.g. BH25 New Forest).
  if (district.startsWith("DT")) return "dorset";

  return "national";
}
