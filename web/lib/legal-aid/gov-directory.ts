/**
 * GOV.UK "Directory of legal aid providers" (Legal Aid Agency): discovery, download and parsing.
 *
 * Pure of database / search-index concerns so it can be unit tested with synthetic workbooks.
 * The newest spreadsheet is discovered from the publication page every run (no hard-coded month).
 */
import { createHash } from "node:crypto";
import type { Listing } from "@/lib/data";
import { mapGovCategoryToADL } from "@/lib/legalAidMapping";
import { normalisePostcode } from "@/lib/search-index/normalise-address";
import { readXlsx, type SheetRows, type Workbook } from "./xlsx-reader";

export const GOV_PUBLICATION_PATH = "/government/publications/directory-of-legal-aid-providers";
export const GOV_PUBLICATION_PAGE = `https://www.gov.uk${GOV_PUBLICATION_PATH}`;
export const GOV_CONTENT_API = `https://www.gov.uk/api/content${GOV_PUBLICATION_PATH}`;
const UA = "LegalShamanLegalAidImport/1.0 (+https://legalshaman.com)";

// ---------------------------------------------------------------------------------------------
// Discovery + download
// ---------------------------------------------------------------------------------------------

export type DiscoveredFile = {
  url: string;
  filename: string;
  /** ISO timestamp GOV.UK last updated the publication (if known). */
  publicUpdatedAt?: string;
  via: "content-api" | "html";
};

/** `261104_Directory_of_provider_GOV.UK_v3.xlsx` -> 2026-11-04 (YYMMDD prefix), else null. */
export function dateFromFilename(filename: string): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})[_-]/.exec(filename);
  if (!m) return null;
  const [yy, mm, dd] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `20${m[1]}-${m[2]}-${m[3]}`;
}

function filenameOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
  } catch {
    return url.split("/").pop() ?? url;
  }
}

/** Choose the newest xlsx among candidates (by YYMMDD filename prefix; fall back to first listed). */
export function pickNewestXlsx(urls: string[]): string | null {
  const xlsx = [...new Set(urls)].filter((u) => /\.xlsx(\?|#|$)/i.test(u));
  if (!xlsx.length) return null;
  const scored = xlsx.map((u, i) => ({ u, d: dateFromFilename(filenameOf(u)) ?? "", i }));
  scored.sort((a, b) => (a.d === b.d ? a.i - b.i : a.d < b.d ? 1 : -1));
  return scored[0]!.u;
}

export async function discoverLatestFile(fetchImpl: typeof fetch = fetch): Promise<DiscoveredFile> {
  const errors: string[] = [];
  try {
    const res = await fetchImpl(GOV_CONTENT_API, { headers: { "user-agent": UA, accept: "application/json" } });
    if (!res.ok) throw new Error(`content API HTTP ${res.status}`);
    const json = (await res.json()) as {
      public_updated_at?: string;
      details?: { attachments?: Array<{ url?: string }> };
    };
    const urls = (json.details?.attachments ?? []).map((a) => a.url ?? "").filter(Boolean);
    const url = pickNewestXlsx(urls);
    if (url) {
      return { url, filename: filenameOf(url), publicUpdatedAt: json.public_updated_at, via: "content-api" };
    }
    errors.push("content API listed no .xlsx attachment");
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  try {
    const res = await fetchImpl(GOV_PUBLICATION_PAGE, { headers: { "user-agent": UA } });
    if (!res.ok) throw new Error(`publication page HTTP ${res.status}`);
    const html = await res.text();
    const urls = [...html.matchAll(/href="([^"]+?\.xlsx[^"]*)"/gi)].map((m) =>
      new URL(m[1]!.replace(/&amp;/g, "&"), GOV_PUBLICATION_PAGE).toString(),
    );
    const url = pickNewestXlsx(urls);
    if (url) return { url, filename: filenameOf(url), via: "html" };
    errors.push("publication page has no .xlsx link");
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  throw new Error(`Could not discover the latest legal aid directory file: ${errors.join("; ")}`);
}

export async function downloadFile(url: string, fetchImpl: typeof fetch = fetch): Promise<Buffer> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !/(^|\.)gov\.uk$/i.test(u.hostname)) {
    throw new Error(`Refusing to download from non-gov.uk host: ${u.hostname}`);
  }
  const res = await fetchImpl(url, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 50_000) throw new Error(`Downloaded file is suspiciously small (${buf.length} bytes).`);
  return buf;
}

export const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

// ---------------------------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------------------------

export type ProviderKind = "office" | "outreach";

export type GovProvider = {
  /** Stable natural key (name + postcode [+ outreach address]); never changes between months. */
  key: string;
  kind: ProviderKind;
  name: string;
  addressLines: string[];
  city: string;
  county: string;
  postcode: string;
  phone: string;
  /** Canonical GOV.UK area-of-law labels held at this location. */
  govCategories: string[];
  /** For outreach locations: key of the provider's main office (if known). */
  parentKey?: string;
  /** Workbook sheets that contributed to this row. */
  sheets: string[];
};

export type ParsedDirectory = {
  /** ISO date the GOV.UK workbook says it was refreshed ("Date Refreshed" on Summary). */
  refreshedOn: string | null;
  providers: GovProvider[];
  stats: {
    sheetRows: Record<string, number>;
    summaryOffices: number;
    hlpasOnlyOffices: number;
    outreachLocations: number;
    skippedNoPostcode: number;
    duplicateRowsMerged: number;
    unknownCategories: string[];
  };
};

export function slugify(s: string): string {
  return (s || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const clean = (v: unknown): string =>
  String(v ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const stripPlaceholders = (v: string): string => (/^\(?blank\)?$/i.test(v) || v === "-" ? "" : v);

/** Canonicalise GOV.UK's inconsistent area-of-law labels (typos, plural, sheet-specific naming). */
export function canonicalCategory(label: string): string {
  const t = clean(label);
  const l = t.toLowerCase();
  if (l === "actions againt the police" || l === "actions against the police") return "Actions against the Police";
  if (l === "immigration") return "Immigration Asylum";
  if (l.startsWith("housing loss prevention advice")) return "Housing Loss Prevention Advice Service";
  return t;
}

export function cleanPhone(raw: string): string {
  const t = clean(raw);
  if (!t) return "";
  const m = /(\+?\d[\d\s()-]{6,})/.exec(t);
  return clean(m ? m[1]! : t);
}

function findHeaderRow(rows: SheetRows, key: string): { row: number; cols: Map<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const r = rows[i] ?? [];
    if (r.some((c) => clean(c).toLowerCase() === key.toLowerCase())) {
      const cols = new Map<string, number>();
      r.forEach((c, idx) => {
        const h = clean(c).toLowerCase();
        if (h && !cols.has(h)) cols.set(h, idx);
      });
      return { row: i, cols };
    }
  }
  return null;
}

function sheetByName(wb: Workbook, wanted: RegExp) {
  return wb.sheets.find((s) => wanted.test(s.name));
}

export function parseRefreshDate(rows: SheetRows): string | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    for (const c of rows[i] ?? []) {
      const m = /Date Refreshed:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(clean(c));
      if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    }
  }
  return null;
}

type Builder = Map<string, GovProvider>;

function addProvider(
  map: Builder,
  p: Omit<GovProvider, "key" | "sheets"> & { keySuffix?: string; sheet: string },
  stats: ParsedDirectory["stats"],
): void {
  const key = `${slugify(p.name)}-${slugify(p.postcode)}${p.keySuffix ? `-${p.keySuffix}` : ""}`;
  const existing = map.get(key);
  if (existing) {
    stats.duplicateRowsMerged++;
    for (const c of p.govCategories) if (!existing.govCategories.includes(c)) existing.govCategories.push(c);
    if (!existing.phone && p.phone) existing.phone = p.phone;
    if (!existing.addressLines.length && p.addressLines.length) existing.addressLines = p.addressLines;
    if (!existing.city && p.city) existing.city = p.city;
    if (!existing.county && p.county) existing.county = p.county;
    if (!existing.sheets.includes(p.sheet)) existing.sheets.push(p.sheet);
    return;
  }
  map.set(key, {
    key,
    kind: p.kind,
    name: p.name,
    addressLines: p.addressLines,
    city: p.city,
    county: p.county,
    postcode: p.postcode,
    phone: p.phone,
    govCategories: [...p.govCategories],
    parentKey: p.parentKey,
    sheets: [p.sheet],
  });
}

const cell = (r: string[], cols: Map<string, number>, name: string): string => {
  const i = cols.get(name.toLowerCase());
  return i === undefined ? "" : stripPlaceholders(clean(r[i]));
};

const cleanName = (n: string) => clean(n).replace(/^@+/, "").trim();
const pc = (v: string) => (v ? normalisePostcode(v) : "");

/** Parse a GOV.UK Directory of legal aid providers workbook. Throws if the structure is unrecognisable. */
export function parseDirectoryWorkbook(wb: Workbook, opts: { includeOutreach?: boolean } = {}): ParsedDirectory {
  const includeOutreach = opts.includeOutreach !== false;
  const stats: ParsedDirectory["stats"] = {
    sheetRows: Object.fromEntries(wb.sheets.map((s) => [s.name, s.rows.length])),
    summaryOffices: 0,
    hlpasOnlyOffices: 0,
    outreachLocations: 0,
    skippedNoPostcode: 0,
    duplicateRowsMerged: 0,
    unknownCategories: [],
  };
  const offices: Builder = new Map();

  // ---- Summary: one row per office, with address, phone and a Yes/blank flag per area of law.
  const summary = sheetByName(wb, /^summary$/i);
  if (!summary) throw new Error("Workbook has no 'Summary' sheet; GOV.UK layout changed.");
  const refreshedOn = parseRefreshDate(summary.rows);
  const sh = findHeaderRow(summary.rows, "Firm Name");
  if (!sh) throw new Error("Summary sheet: 'Firm Name' header not found; GOV.UK layout changed.");
  for (const need of ["postcode", "telephone number", "address line 1"]) {
    if (!sh.cols.has(need)) throw new Error(`Summary sheet: required column '${need}' missing.`);
  }
  const phoneIdx = sh.cols.get("telephone number")!;
  const catCols = [...sh.cols.entries()].filter(([, idx]) => idx > phoneIdx).sort((a, b) => a[1] - b[1]);
  const headerRow = summary.rows[sh.row]!;
  if (catCols.length < 8) throw new Error("Summary sheet: fewer than 8 area-of-law columns found.");
  for (let i = sh.row + 1; i < summary.rows.length; i++) {
    const r = summary.rows[i] ?? [];
    const name = cleanName(cell(r, sh.cols, "Firm Name"));
    if (!name) continue;
    const postcode = pc(cell(r, sh.cols, "Postcode"));
    if (!postcode) {
      stats.skippedNoPostcode++;
      continue;
    }
    const cats = catCols
      .filter(([, idx]) => /^y(es)?$/i.test(clean(r[idx])))
      .map(([, idx]) => canonicalCategory(clean(headerRow[idx])));
    addProvider(
      offices,
      {
        kind: "office",
        name,
        addressLines: ["address line 1", "address line 2", "address line 3"]
          .map((c) => cell(r, sh.cols, c))
          .filter(Boolean),
        city: cell(r, sh.cols, "City"),
        county: cell(r, sh.cols, "County"),
        postcode,
        phone: cleanPhone(cell(r, sh.cols, "Telephone Number")),
        govCategories: cats,
        sheet: "Summary",
      },
      stats,
    );
    stats.summaryOffices++;
  }
  const nSummary = offices.size;

  // ---- HLPAS: occasionally lists offices that are not in Summary (different address/postcode).
  const hl = sheetByName(wb, /housing loss prevention/i);
  if (hl) {
    const h = findHeaderRow(hl.rows, "Provider Name");
    if (h) {
      for (let i = h.row + 1; i < hl.rows.length; i++) {
        const r = hl.rows[i] ?? [];
        const name = cleanName(cell(r, h.cols, "Provider Name"));
        const postcode = pc(cell(r, h.cols, "Postcode"));
        if (!name || !postcode) continue;
        const before = offices.size;
        addProvider(
          offices,
          {
            kind: "office",
            name,
            addressLines: ["address line 1", "address line 2", "address line 3"]
              .map((c) => cell(r, h.cols, c))
              .filter(Boolean),
            city: "",
            county: "",
            postcode,
            phone: cleanPhone(cell(r, h.cols, "Telephone Number")),
            govCategories: ["Housing Loss Prevention Advice Service"],
            sheet: hl.name,
          },
          stats,
        );
        if (offices.size > before) stats.hlpasOnlyOffices++;
      }
    }
  }

  // Phone lookup for outreach rows: by (name, postcode) then by name when unambiguous.
  const phoneByName = new Map<string, Set<string>>();
  for (const o of offices.values()) {
    if (!o.phone) continue;
    const k = slugify(o.name);
    if (!phoneByName.has(k)) phoneByName.set(k, new Set());
    phoneByName.get(k)!.add(o.phone);
  }
  const phoneFor = (name: string, mainPostcode?: string): string => {
    if (mainPostcode) {
      const o = offices.get(`${slugify(name)}-${slugify(mainPostcode)}`);
      if (o?.phone) return o.phone;
    }
    const set = phoneByName.get(slugify(name));
    return set && set.size === 1 ? [...set][0]! : "";
  };

  const outreach: Builder = new Map();

  // ---- Mediation outreach locations: provider main office + each outreach address.
  const med = includeOutreach ? sheetByName(wb, /mediation outreach/i) : undefined;
  if (med) {
    const h = findHeaderRow(med.rows, "Provider Name");
    if (h) {
      for (let i = h.row + 1; i < med.rows.length; i++) {
        const r = med.rows[i] ?? [];
        const name = cleanName(cell(r, h.cols, "Provider Name"));
        if (!name) continue;
        const mainPc = pc(cell(r, h.cols, "Postcode"));
        const outPc = pc(cell(r, h.cols, "Outreach Location Post Code"));
        if (!outPc) {
          stats.skippedNoPostcode++;
          continue;
        }
        const lines = ["outreach location address1", "outreach location address2", "outreach location address3"]
          .map((c) => cell(r, h.cols, c))
          .filter(Boolean);
        if (offices.has(`${slugify(name)}-${slugify(outPc)}`)) continue; // already an office
        addProvider(
          outreach,
          {
            kind: "outreach",
            name,
            addressLines: lines,
            city: "",
            county: "",
            postcode: outPc,
            phone: phoneFor(name, mainPc),
            govCategories: ["Mediation"],
            parentKey: mainPc ? `${slugify(name)}-${slugify(mainPc)}` : undefined,
            keySuffix: lines[0] ? `outreach-${slugify(lines[0]).slice(0, 40)}` : "outreach",
            sheet: med.name,
          },
          stats,
        );
      }
    }
  }

  // ---- Part-time / outreach presence for civil categories (incl. HLPAS in-court locations).
  const pt = includeOutreach ? sheetByName(wb, /part.?time|pt\s*&\s*o/i) : undefined;
  if (pt) {
    const h = findHeaderRow(pt.rows, "Provider Name");
    if (h) {
      const addrCols = [1, 2, 3].map((n) => `part-time or outreach loc address line${n}`);
      for (let i = h.row + 1; i < pt.rows.length; i++) {
        const r = pt.rows[i] ?? [];
        const name = cleanName(cell(r, h.cols, "Provider Name"));
        if (!name) continue;
        const outPc = pc(cell(r, h.cols, "Part-time or Outreach Loc Postcode"));
        if (!outPc) {
          stats.skippedNoPostcode++;
          continue;
        }
        const lines = addrCols.map((c) => cell(r, h.cols, c)).filter(Boolean);
        if (offices.has(`${slugify(name)}-${slugify(outPc)}`)) continue;
        const cat = canonicalCategory(cell(r, h.cols, "Category of Law"));
        addProvider(
          outreach,
          {
            kind: "outreach",
            name,
            addressLines: lines,
            city: "",
            county: "",
            postcode: outPc,
            phone: phoneFor(name),
            govCategories: cat ? [cat] : [],
            keySuffix: lines[0] ? `outreach-${slugify(lines[0]).slice(0, 40)}` : "outreach",
            sheet: pt.name,
          },
          stats,
        );
      }
    }
  }
  stats.outreachLocations = outreach.size;

  const providers = [...offices.values(), ...outreach.values()];
  // Unknown (unmapped) categories fall back to the default; surface them so the mapping gets extended.
  const unknown = new Set<string>();
  for (const p of providers) {
    for (const c of p.govCategories) {
      const m = mapGovCategoryToADL(c);
      if (m.subcategorySlug === "human-rights" && !/police|public authorit/i.test(c)) unknown.add(c);
    }
  }
  stats.unknownCategories = [...unknown];
  if (nSummary < 1000) {
    throw new Error(`Summary sheet parsed only ${nSummary} offices (expected ~3,000+); refusing to continue.`);
  }
  return { refreshedOn, providers, stats };
}

export function parseDirectoryFile(buf: Buffer, opts: { includeOutreach?: boolean } = {}): ParsedDirectory {
  return parseDirectoryWorkbook(readXlsx(buf), opts);
}

// ---------------------------------------------------------------------------------------------
// Derived values
// ---------------------------------------------------------------------------------------------

/** Distinct app subcategory slugs (with GOV.UK labels) for a provider. */
export function subcategoriesFor(p: Pick<GovProvider, "govCategories">): Array<{
  slug: string;
  parent: string;
  govLabels: string[];
}> {
  const bySlug = new Map<string, { slug: string; parent: string; govLabels: string[] }>();
  const cats = p.govCategories.length ? p.govCategories : [""];
  for (const c of cats) {
    const m = mapGovCategoryToADL(c);
    const cur = bySlug.get(m.subcategorySlug) ?? { slug: m.subcategorySlug, parent: m.parentCategory, govLabels: [] };
    if (c && !cur.govLabels.includes(c)) cur.govLabels.push(c);
    bySlug.set(m.subcategorySlug, cur);
  }
  return [...bySlug.values()];
}

/** Stable content hash for change detection (includes derived subcategories so mapping changes re-sync; excludes geo and timestamps). */
export function contentHash(p: GovProvider): string {
  return createHash("sha1")
    .update(
      JSON.stringify([
        p.kind,
        p.name,
        p.addressLines,
        p.city,
        p.county,
        p.postcode,
        p.phone,
        [...p.govCategories].sort(),
        subcategoriesFor(p).map((x) => x.slug).sort(),
        p.parentKey ?? null,
      ]),
    )
    .digest("hex");
}

export function monthLabel(isoDate: string | null): string {
  if (!isoDate) return "unknown month";
  const [y, m] = isoDate.split("-");
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${names[Number(m) - 1] ?? m} ${y}`;
}

export type ListingSource = Pick<
  GovProvider,
  "key" | "kind" | "name" | "addressLines" | "city" | "postcode" | "phone" | "govCategories" | "parentKey"
> & { latitude?: number | null; longitude?: number | null };

/** One app Listing per (location, subcategory). IDs keep the legacy `<name>-<postcode>-<subcategory>` scheme. */
export function providerToListings(p: ListingSource, sourceMonth: string): Listing[] {
  const subs = subcategoriesFor(p);
  return subs.map((s) => {
    const areas = s.govLabels.length ? s.govLabels.join(", ") : "";
    const base =
      p.kind === "outreach"
        ? "Legal aid provider outreach location (GOV.UK directory)."
        : "Legal aid provider office (GOV.UK Directory of legal aid providers).";
    const listing: Listing = {
      id: slugify(`${p.name}-${p.postcode}-${s.slug}`),
      businessName: p.name,
      contactName: "Legal Aid Adviser",
      phone: p.phone,
      email: "",
      address: p.addressLines.join(", "),
      city: p.city,
      postcode: p.postcode,
      category: s.parent,
      subcategory: s.slug,
      description: `${base} ${areas ? `Area of law: ${areas}. ` : ""}Source: ${sourceMonth}.`.replace(/\s+/g, " ").trim(),
      isFree: false,
      isSponsored: false,
      isLegalAid: true,
      legalAidGovCategory: areas || undefined,
    };
    if (p.latitude != null && p.longitude != null) {
      listing.latitude = p.latitude;
      listing.longitude = p.longitude;
    }
    return listing;
  });
}
