import mapping from "@/data/dorset-bcp-postcode-districts.json";

export type CarersRegion = "national" | "dorset" | "bcp" | "ambiguous";

type DistrictAuthority = "dorset" | "bcp" | "ambiguous" | "national";

const DISTRICTS = mapping.districts as Record<string, DistrictAuthority>;
const TOWNS = mapping.towns as Record<string, DistrictAuthority>;

/** Extract outward postcode district (e.g. BH20, DT1) from free text. */
export function extractPostcodeDistrict(location: string): string | null {
  const m = location.trim().toUpperCase().match(/\b([A-Z]{1,2}\d{1,2}[A-Z]?)\b/);
  return m?.[1] ?? null;
}

function authorityToRegion(authority: DistrictAuthority): CarersRegion {
  if (authority === "dorset") return "dorset";
  if (authority === "bcp") return "bcp";
  if (authority === "ambiguous") return "ambiguous";
  return "national";
}

/**
 * Detect Dorset Council vs BCP vs ambiguous vs national from a region query
 * or free text town / postcode. District mapping is sourced from
 * data/dorset-bcp-postcode-districts.json (ONS-backed Wikipedia LAD table).
 */
export function detectCarersRegion(input: {
  region?: string | null;
  location?: string | null;
}): CarersRegion {
  const region = (input.region || "").trim().toLowerCase();
  if (region === "dorset") return "dorset";
  if (region === "bcp" || region === "bournemouth" || region === "poole") return "bcp";
  if (region === "ambiguous" || region === "both") return "ambiguous";

  const location = (input.location || "").trim().toLowerCase();
  if (!location) return "national";

  // Explicit council / brand phrases first.
  if (/\bbcp\b|bournemouth,\s*christchurch\s*(and|&)\s*poole/.test(location)) return "bcp";
  if (/\bdorset council\b/.test(location)) return "dorset";

  // Town names (longest keys first so "wimborne minster" beats "wimborne").
  const townKeys = Object.keys(TOWNS).sort((a, b) => b.length - a.length);
  for (const town of townKeys) {
    const re = new RegExp(`\\b${town.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (re.test(location)) return authorityToRegion(TOWNS[town]!);
  }

  if (/\bdorset\b/.test(location)) return "dorset";

  const district = extractPostcodeDistrict(location);
  if (district && DISTRICTS[district]) {
    return authorityToRegion(DISTRICTS[district]!);
  }

  // Unknown DT* still means Dorset Council area for carer routing.
  if (district?.startsWith("DT")) return "dorset";

  return "national";
}

export function dorsetBcpMappingMeta(): {
  checkedOn: string;
  sources: string[];
  note: string;
} {
  return {
    checkedOn: mapping.checkedOn,
    sources: mapping.sources,
    note: mapping.note,
  };
}
