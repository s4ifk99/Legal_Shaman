/**
 * Resolve what a user typed ("TN1 1AA", "E1", "Tunbridge Wells") to coordinates so
 * solicitor matching can rank by real distance.
 *
 * - Full postcodes and outward codes come from postcodes.io (postcodes are looked up,
 *   never matched against firm names).
 * - Town / city names come from the postcodes.io OS Open Names "places" lookup.
 * - Results are cached in-process (postcodes and towns do not move), including short-lived
 *   "not found" entries so a typo cannot hammer the API.
 *
 * No server-only import so it can be unit tested; the fetcher is injectable.
 */

export type UkOrigin = {
  lat: number;
  lng: number;
  /** What the user typed, tidied — used in labels ("near Tunbridge Wells"). */
  label: string;
  kind: "postcode" | "outcode" | "place";
  country?: string;
  /** postcodes.io only knew the old (terminated) postcode; coordinates are still usable. */
  approximate?: boolean;
};

export type ParsedLocation =
  | { kind: "postcode"; postcode: string; outcode: string; label: string }
  | { kind: "outcode"; outcode: string; label: string }
  | { kind: "place"; name: string; context: string; label: string };

const FULL_POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const OUTCODE_ONLY = /^[A-Z]{1,2}\d[A-Z\d]?$/i;
const FILLER =
  /\b(?:i(?:'m| am)? (?:live|based|located)|living|live|based|located|near|nearby|around|close to|within|in|at|the|area|of|postcode|post code|town|city|uk|united kingdom|u\.k\.)\b/gi;

/** Decide whether free text is a postcode, an outward code, or a place name. */
export function parseLocationHint(raw: string): ParsedLocation | null {
  const text = String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;

  const full = text.match(FULL_POSTCODE);
  if (full) {
    const outcode = full[1].toUpperCase();
    return {
      kind: "postcode",
      postcode: `${outcode} ${full[2].toUpperCase()}`,
      outcode,
      label: `${outcode} ${full[2].toUpperCase()}`,
    };
  }

  const stripped = text.replace(FILLER, " ").replace(/[^A-Za-z0-9\s,'’.-]/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped) return null;
  if (OUTCODE_ONLY.test(stripped)) {
    const outcode = stripped.toUpperCase();
    return { kind: "outcode", outcode, label: outcode };
  }

  // "Tunbridge Wells, Kent" → name "Tunbridge Wells", context "Kent"
  const [first, ...rest] = stripped.split(",");
  const name = first.trim();
  if (name.length < 2 || !/[A-Za-z]/.test(name)) return null;
  return {
    kind: "place",
    name,
    context: rest.join(" ").trim(),
    label: stripped.replace(/\s*,\s*/g, ", "),
  };
}

export type Fetcher = (url: string, timeoutMs: number) => Promise<{ status: number; json: unknown } | null>;

const defaultFetcher: Fetcher = async (url, timeoutMs) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  } catch {
    return null;
  }
};

type CacheEntry = { value: UkOrigin | null; expires: number };
const CACHE = new Map<string, CacheEntry>();
const CACHE_MAX = 3000;
const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;

function cacheGet(key: string): CacheEntry | undefined {
  const e = CACHE.get(key);
  if (!e) return undefined;
  if (e.expires < Date.now()) {
    CACHE.delete(key);
    return undefined;
  }
  // refresh recency
  CACHE.delete(key);
  CACHE.set(key, e);
  return e;
}

function cacheSet(key: string, value: UkOrigin | null) {
  if (CACHE.size >= CACHE_MAX) {
    const oldest = CACHE.keys().next().value;
    if (oldest !== undefined) CACHE.delete(oldest);
  }
  CACHE.set(key, { value, expires: Date.now() + (value ? HIT_TTL_MS : MISS_TTL_MS) });
}

/** Test helper. */
export function clearUkLocationCache() {
  CACHE.clear();
}

const API = "https://api.postcodes.io";
const TIMEOUT_MS = 6000;

const UK_BOUNDS = { latMin: 49.5, latMax: 61, lngMin: -8.7, lngMax: 2 };
function inUk(lat: unknown, lng: unknown): lat is number {
  const la = Number(lat);
  const ln = Number(lng);
  return (
    Number.isFinite(la) &&
    Number.isFinite(ln) &&
    la >= UK_BOUNDS.latMin &&
    la <= UK_BOUNDS.latMax &&
    ln >= UK_BOUNDS.lngMin &&
    ln <= UK_BOUNDS.lngMax
  );
}

type PlaceRow = {
  name_1?: string;
  name_2?: string;
  local_type?: string;
  county_unitary?: string;
  region?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
};

const TYPE_BONUS: Record<string, number> = {
  City: 9,
  Town: 8,
  "Suburban Area": 5,
  Village: 4,
  "Other Settlement": 3,
};

function foldName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pick the settlement that best matches what was typed. Exported for tests. */
export function pickBestPlace(rows: PlaceRow[], name: string, context = ""): PlaceRow | null {
  const q = foldName(name);
  const ctx = foldName(context);
  if (!q) return null;
  let best: { row: PlaceRow; score: number } | null = null;
  for (const row of rows) {
    if (!inUk(row.latitude, row.longitude)) continue;
    const n = foldName(row.name_1 || "");
    const n2 = foldName(row.name_2 || "");
    if (!n) continue;
    let score = 0;
    if (n === q || n2 === q) score = 100;
    else if (n === `royal ${q}` || n === `city of ${q}` || n === `${q} city`) score = 92;
    // "Newcastle" → "Newcastle upon Tyne", "Brighton" → "Brighton and Hove"
    else if (/^(upon|on|and|in|under|with|cum) /.test(n.slice(q.length + 1)) && n.startsWith(`${q} `)) score = 70;
    else continue; // "Wells" must not turn into "Nine Wells" or "Wells Green"
    score += TYPE_BONUS[row.local_type || ""] ?? 1;
    if (ctx) {
      const hay = foldName(`${row.county_unitary || ""} ${row.region || ""} ${row.country || ""}`);
      if (hay.includes(ctx)) score += 15;
    }
    if (!best || score > best.score) best = { row, score };
  }
  return best && best.score >= 60 ? best.row : null;
}

async function viaPostcode(
  p: Extract<ParsedLocation, { kind: "postcode" }>,
  fetcher: Fetcher,
): Promise<UkOrigin | null> {
  const res = await fetcher(`${API}/postcodes/${encodeURIComponent(p.postcode.replace(/\s+/g, ""))}`, TIMEOUT_MS);
  if (!res) return null;
  const json = res.json as {
    result?: { latitude?: number; longitude?: number; country?: string } | null;
    terminated?: { latitude?: number; longitude?: number };
  } | null;
  if (res.status === 200 && json?.result && inUk(json.result.latitude, json.result.longitude)) {
    return {
      lat: Number(json.result.latitude),
      lng: Number(json.result.longitude),
      label: p.label,
      kind: "postcode",
      country: json.result.country,
    };
  }
  if (res.status === 404 && json?.terminated && inUk(json.terminated.latitude, json.terminated.longitude)) {
    // e.g. TN1 1AA: retired postcode, but the coordinates are still the right street.
    return {
      lat: Number(json.terminated.latitude),
      lng: Number(json.terminated.longitude),
      label: p.label,
      kind: "postcode",
      approximate: true,
    };
  }
  if (res.status === 404) {
    // Unknown full postcode: fall back to its outward code rather than failing.
    const o = await viaOutcode({ kind: "outcode", outcode: p.outcode, label: p.label }, fetcher);
    return o ? { ...o, label: p.label, approximate: true } : null;
  }
  return null;
}

async function viaOutcode(
  p: Extract<ParsedLocation, { kind: "outcode" }>,
  fetcher: Fetcher,
): Promise<UkOrigin | null> {
  const res = await fetcher(`${API}/outcodes/${encodeURIComponent(p.outcode)}`, TIMEOUT_MS);
  if (!res || res.status !== 200) return null;
  const r = (res.json as { result?: { latitude?: number; longitude?: number; country?: string[] } | null } | null)
    ?.result;
  if (!r || !inUk(r.latitude, r.longitude)) return null;
  return {
    lat: Number(r.latitude),
    lng: Number(r.longitude),
    label: p.label,
    kind: "outcode",
    country: Array.isArray(r.country) ? r.country[0] : undefined,
  };
}

async function viaPlace(
  p: Extract<ParsedLocation, { kind: "place" }>,
  fetcher: Fetcher,
): Promise<UkOrigin | null> {
  const res = await fetcher(`${API}/places?q=${encodeURIComponent(p.name)}&limit=20`, TIMEOUT_MS);
  if (!res || res.status !== 200) return null;
  const rows = (res.json as { result?: PlaceRow[] | null } | null)?.result;
  if (!Array.isArray(rows)) return null;
  const best = pickBestPlace(rows, p.name, p.context);
  if (!best) return null;
  return {
    lat: Number(best.latitude),
    lng: Number(best.longitude),
    label: p.label,
    kind: "place",
    country: best.country,
  };
}

/**
 * Resolve a free-text location to coordinates, or null when it isn't a UK place we can find
 * (or the lookup service is unreachable).
 */
export async function resolveUkOrigin(
  hint: string,
  opts: { fetcher?: Fetcher } = {},
): Promise<UkOrigin | null> {
  const parsed = parseLocationHint(hint);
  if (!parsed) return null;
  const fetcher = opts.fetcher ?? defaultFetcher;
  const key =
    parsed.kind === "postcode"
      ? `pc:${parsed.postcode}`
      : parsed.kind === "outcode"
        ? `oc:${parsed.outcode}`
        : `pl:${foldName(parsed.name)}|${foldName(parsed.context)}`;
  const hit = cacheGet(key);
  if (hit) return hit.value ? { ...hit.value, label: parsed.label } : null;

  // A network failure must not be remembered as "place not found".
  let unreachable = false;
  const tracked: Fetcher = async (url, ms) => {
    const r = await fetcher(url, ms);
    if (!r) unreachable = true;
    return r;
  };

  let origin: UkOrigin | null;
  if (parsed.kind === "postcode") origin = await viaPostcode(parsed, tracked);
  else if (parsed.kind === "outcode") origin = await viaOutcode(parsed, tracked);
  else origin = await viaPlace(parsed, tracked);

  if (origin || !unreachable) cacheSet(key, origin);
  return origin;
}
