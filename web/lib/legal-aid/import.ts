/**
 * Idempotent import of the GOV.UK Directory of legal aid providers into the data Postgres
 * (`legal_aid_providers`) + the Typesense `legal_entities` index.
 *
 * - discovers the newest .xlsx on the publication page (no hard-coded month)
 * - upserts offices + outreach locations (phone, address, postcode, geo, areas of law)
 * - providers that drop out of the directory are marked active=false (never deleted) and removed from search
 * - reindexes Typesense legal-aid docs from the active rows and removes stale docs
 * - dry-run (default in the CLI) changes nothing in the DB / index
 *
 * Only ever talks to DATA_DATABASE_URL (never the accounts / Neon DATABASE_URL fallback).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { Listing } from "@/lib/data";
import { prisma } from "@/lib/db/prisma";
import { LEGAL_ENTITIES_COLLECTION } from "@/lib/search-index/config";
import { syncLegalEntitiesToTypesense } from "@/lib/search-index/sync-typesense";
import { buildTypesenseListingsClientFromEnv } from "@/lib/search/typesense-listings-client";
import {
  contentHash,
  dateFromFilename,
  discoverLatestFile,
  downloadFile,
  monthLabel,
  parseDirectoryFile,
  providerToListings,
  sha256,
  subcategoriesFor,
  type GovProvider,
  type ParsedDirectory,
} from "./gov-directory";
import { bulkGeocodePostcodes, type LatLng } from "./postcode-geo";

export type ImportOptions = {
  /** Compute and report everything, write nothing to the DB or the search index. */
  dryRun: boolean;
  /** Use a local .xlsx instead of discovering/downloading. */
  file?: string;
  /** Download this URL instead of discovering the newest one. */
  url?: string;
  /** Exit early (no DB changes) if the file's sha256 matches the last successful import. */
  skipUnchanged?: boolean;
  /** Bypass safety limits and the unchanged check. */
  force?: boolean;
  skipIndex?: boolean;
  skipGeo?: boolean;
  /** Exclude outreach / part-time locations (mediation outreach, civil PT&O); offices only. */
  noOutreach?: boolean;
  /** Rewrite web/data/legal-aid-listings(.-meta).json from the result (works in dry-run too). */
  writeSnapshot?: boolean;
  /** Abort if more than this share of currently-active rows would be inactivated (default 0.25). */
  maxInactivateShare?: number;
  log?: (msg: string) => void;
};

export type ImportSummary = {
  dryRun: boolean;
  status: "success" | "dry_run" | "skipped_unchanged";
  source: { url: string | null; filename: string; sha256: string; month: string; refreshedOn: string | null; monthLabel: string };
  rowsParsed: number;
  byKind: { office: number; outreach: number };
  providers: { added: number; updated: number; unchanged: number; reactivated: number; inactivated: number; activeAfter: number };
  baseline: "database" | "empty (table not migrated yet)";
  listings: {
    total: number;
    bySubcategory: Record<string, number>;
    withPhone: number;
    withAddress: number;
    withCoords: number | null;
    vsSnapshot: { snapshotTotal: number; added: number; removed: number; changed: number };
  };
  index: { attempted: boolean; existingDocs: number | null; upserted: number; deleted: number; wouldDelete: number | null; wouldUpsert: number };
  geo: { postcodesNeeded: number; resolved: number; unresolved: number };
  unknownCategories: string[];
  warnings: string[];
};

const SNAPSHOT_PATH = resolve(process.cwd(), "data/legal-aid-listings.json");
const SNAPSHOT_META_PATH = resolve(process.cwd(), "data/legal-aid-listings-meta.json");
const chunk = <T>(a: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

type DbRow = { officeKey: string; contentHash: string; active: boolean };

async function loadExisting(): Promise<{ rows: Map<string, DbRow>; tableMissing: boolean }> {
  try {
    const rows = await prisma.legalAidProvider.findMany({ select: { officeKey: true, contentHash: true, active: true } });
    return { rows: new Map(rows.map((r) => [r.officeKey, r])), tableMissing: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/does not exist|P2021|relation .* legal_aid_providers/i.test(msg)) return { rows: new Map(), tableMissing: true };
    throw e;
  }
}

function readSnapshot(): Listing[] {
  try {
    return JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as Listing[];
  } catch {
    return [];
  }
}

function dedupeListings(listings: Listing[]): Listing[] {
  const seen = new Map<string, Listing>();
  for (const l of listings) if (!seen.has(l.id)) seen.set(l.id, l);
  return [...seen.values()].sort((a, b) => a.businessName.localeCompare(b.businessName) || a.id.localeCompare(b.id));
}

function listingFingerprint(l: Listing): string {
  return JSON.stringify([l.businessName, l.phone, l.address, l.city, l.postcode, l.subcategory]);
}

export function diffAgainstSnapshot(next: Listing[], snapshot: Listing[]) {
  const prev = new Map(snapshot.map((l) => [l.id, listingFingerprint(l)]));
  let added = 0;
  let changed = 0;
  const nextIds = new Set<string>();
  for (const l of next) {
    nextIds.add(l.id);
    const p = prev.get(l.id);
    if (p === undefined) added++;
    else if (p !== listingFingerprint(l)) changed++;
  }
  let removed = 0;
  for (const id of prev.keys()) if (!nextIds.has(id)) removed++;
  return { snapshotTotal: snapshot.length, added, removed, changed };
}

async function existingIndexIds(client: NonNullable<ReturnType<typeof buildTypesenseListingsClientFromEnv>>): Promise<string[]> {
  const raw = (await client
    .collections(LEGAL_ENTITIES_COLLECTION)
    .documents()
    .export({ filter_by: "entityType:=`legal_aid_provider`", include_fields: "id" })) as unknown as string;
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => (JSON.parse(l) as { id: string }).id);
}

async function resolveGeo(
  providers: Array<{ postcode: string }>,
  known: Map<string, LatLng>,
  skip: boolean,
): Promise<{ coords: Map<string, LatLng>; needed: number; resolved: number; unresolved: number }> {
  const postcodes = [...new Set(providers.map((p) => p.postcode))];
  const coords = new Map(known);
  const missing = postcodes.filter((p) => !coords.has(p));
  if (skip || !missing.length) return { coords, needed: missing.length, resolved: 0, unresolved: skip ? missing.length : 0 };
  // Reuse the shared geocode cache (read-only) before hitting postcodes.io.
  try {
    for (const part of chunk(missing, 500)) {
      const rows = await prisma.geocodedLocation.findMany({
        where: { normalizedInput: { in: part.map((p) => `pc:${p}`) } },
        select: { normalizedInput: true, latitude: true, longitude: true },
      });
      for (const r of rows) {
        if (r.latitude != null && r.longitude != null) {
          coords.set(r.normalizedInput.slice(3), { latitude: r.latitude, longitude: r.longitude });
        }
      }
    }
  } catch {
    // cache is an optimisation only
  }
  const still = missing.filter((p) => !coords.has(p));
  const { found } = await bulkGeocodePostcodes(still);
  for (const [k, v] of found) {
    // postcodes.io echoes the query we sent (already normalised "AB1 2CD").
    coords.set(k, v);
  }
  const unresolved = missing.filter((p) => !coords.has(p)).length;
  return { coords, needed: missing.length, resolved: missing.length - unresolved, unresolved };
}

function writeSnapshotFiles(
  listings: Listing[],
  meta: { url: string | null; filename: string; sha: string; month: string; refreshedOn: string | null; sheetRows: Record<string, number> },
) {
  writeFileSync(SNAPSHOT_PATH, JSON.stringify(listings, null, 2) + "\n", "utf8");
  const bySub: Record<string, number> = {};
  for (const l of listings) bySub[l.subcategory] = (bySub[l.subcategory] ?? 0) + 1;
  writeFileSync(
    SNAPSHOT_META_PATH,
    JSON.stringify(
      {
        source_page: "https://www.gov.uk/government/publications/directory-of-legal-aid-providers",
        source_xlsx_url: meta.url,
        source_filename: meta.filename,
        source_sha256: meta.sha,
        source_month: meta.month,
        refreshed_on: meta.refreshedOn,
        pulled_at_utc: new Date().toISOString().replace(/\.\d+Z$/, "+00:00"),
        total_listings: listings.length,
        total_sheets: Object.keys(meta.sheetRows).length,
        sheet_stats: Object.entries(meta.sheetRows).map(([sheet, rows]) => ({ sheet, rows })),
        listings_by_subcategory: bySub,
        generated_by: "web/scripts/import-legal-aid-providers.ts",
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
}

function rowToListingSource(r: {
  officeKey: string;
  kind: string;
  name: string;
  addressLines: string[];
  city: string | null;
  postcode: string;
  phone: string | null;
  govCategories: string[];
  parentOfficeKey: string | null;
  latitude: number | null;
  longitude: number | null;
}) {
  return {
    key: r.officeKey,
    kind: (r.kind === "outreach" ? "outreach" : "office") as "office" | "outreach",
    name: r.name,
    addressLines: r.addressLines,
    city: r.city ?? "",
    postcode: r.postcode,
    phone: r.phone ?? "",
    govCategories: r.govCategories,
    parentKey: r.parentOfficeKey ?? undefined,
    latitude: r.latitude,
    longitude: r.longitude,
  };
}

export async function runLegalAidImport(opts: ImportOptions): Promise<ImportSummary> {
  const log = opts.log ?? ((m: string) => console.info(m));
  const warnings: string[] = [];
  if (!process.env.DATA_DATABASE_URL?.trim()) {
    throw new Error("DATA_DATABASE_URL must be set: this job only writes to the data Postgres, never to DATABASE_URL (Neon).");
  }

  // ---- 1. Source file
  let buf: Buffer;
  let sourceUrl: string | null = null;
  let filename: string;
  let publicUpdatedAt: string | undefined;
  if (opts.file) {
    buf = readFileSync(opts.file);
    filename = basename(opts.file);
    log(`[legal-aid] using local file ${filename}`);
  } else {
    if (opts.url) {
      sourceUrl = opts.url;
      filename = decodeURIComponent(new URL(opts.url).pathname.split("/").pop() ?? "directory.xlsx");
    } else {
      const found = await discoverLatestFile();
      sourceUrl = found.url;
      filename = found.filename;
      publicUpdatedAt = found.publicUpdatedAt;
      log(`[legal-aid] discovered ${filename} via ${found.via}`);
    }
    buf = await downloadFile(sourceUrl);
  }
  const sha = sha256(buf);

  // ---- 2. Idempotency short-circuit
  if (opts.skipUnchanged && !opts.force && !opts.dryRun) {
    try {
      const last = await prisma.legalAidImportRun.findFirst({
        where: { status: "success", sourceSha256: sha },
        orderBy: { startedAt: "desc" },
      });
      if (last) {
        log(`[legal-aid] file unchanged since import ${last.id} (${last.sourceMonth}); nothing to do`);
        await prisma.legalAidImportRun.create({
          data: { status: "skipped_unchanged", finishedAt: new Date(), sourceUrl, sourceFilename: filename, sourceSha256: sha, sourceMonth: last.sourceMonth },
        });
        return {
          dryRun: false,
          status: "skipped_unchanged",
          source: { url: sourceUrl, filename, sha256: sha, month: last.sourceMonth ?? "", refreshedOn: null, monthLabel: monthLabel(last.sourceMonth ? `${last.sourceMonth}-01` : null) },
          rowsParsed: 0,
          byKind: { office: 0, outreach: 0 },
          providers: { added: 0, updated: 0, unchanged: 0, reactivated: 0, inactivated: 0, activeAfter: last.activeTotal },
          baseline: "database",
          listings: { total: 0, bySubcategory: {}, withPhone: 0, withAddress: 0, withCoords: null, vsSnapshot: { snapshotTotal: 0, added: 0, removed: 0, changed: 0 } },
          index: { attempted: false, existingDocs: null, upserted: 0, deleted: 0, wouldDelete: null, wouldUpsert: 0 },
          geo: { postcodesNeeded: 0, resolved: 0, unresolved: 0 },
          unknownCategories: [],
          warnings,
        };
      }
    } catch (e) {
      warnings.push(`unchanged check skipped: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    }
  }

  // ---- 3. Parse
  const parsed: ParsedDirectory = parseDirectoryFile(buf, { includeOutreach: !opts.noOutreach });
  const refreshed = parsed.refreshedOn ?? dateFromFilename(filename) ?? publicUpdatedAt?.slice(0, 10) ?? null;
  if (!refreshed) throw new Error("Could not determine the edition date of the workbook.");
  const month = refreshed.slice(0, 7);
  log(`[legal-aid] parsed ${parsed.providers.length} locations from ${filename} (${monthLabel(refreshed)})`);
  if (parsed.stats.unknownCategories.length) warnings.push(`unmapped GOV.UK categories fell back to human-rights: ${parsed.stats.unknownCategories.join(", ")}`);

  const withHash = parsed.providers.map((p) => ({ p, hash: contentHash(p) }));

  // ---- 4. Diff against the DB
  const { rows: existing, tableMissing } = await loadExisting();
  if (tableMissing && !opts.dryRun) {
    throw new Error("Table legal_aid_providers is missing. Run `npm run db:migrate:data` first (data DB only).");
  }
  let added = 0, updated = 0, unchanged = 0, reactivated = 0;
  const toCreate: typeof withHash = [];
  const toUpdate: typeof withHash = [];
  const toTouch: string[] = [];
  const seen = new Set<string>();
  for (const x of withHash) {
    seen.add(x.p.key);
    const e = existing.get(x.p.key);
    if (!e) { added++; toCreate.push(x); }
    else if (!e.active) { reactivated++; toUpdate.push(x); }
    else if (e.contentHash !== x.hash) { updated++; toUpdate.push(x); }
    else { unchanged++; toTouch.push(x.p.key); }
  }
  const toInactivate = [...existing.values()].filter((e) => e.active && !seen.has(e.officeKey)).map((e) => e.officeKey);
  const activeBefore = [...existing.values()].filter((e) => e.active).length;

  // ---- 5. Safety limits
  const maxShare = opts.maxInactivateShare ?? 0.25;
  if (!opts.force) {
    if (parsed.providers.length < 1500) throw new Error(`Only ${parsed.providers.length} locations parsed (<1500); refusing. Use --force to override.`);
    if (activeBefore > 0 && toInactivate.length / activeBefore > maxShare) {
      throw new Error(`Would inactivate ${toInactivate.length}/${activeBefore} active providers (> ${Math.round(maxShare * 100)}%); refusing. Use --force to override.`);
    }
  }

  // ---- 6. Geo (dry-run reads cache + postcodes.io but writes nothing to the DB)
  const knownGeo = new Map<string, LatLng>();
  if (!tableMissing) {
    const have = await prisma.legalAidProvider.findMany({ where: { latitude: { not: null }, longitude: { not: null } }, select: { postcode: true, latitude: true, longitude: true } });
    for (const r of have) knownGeo.set(r.postcode, { latitude: r.latitude!, longitude: r.longitude! });
  }
  const geo = await resolveGeo(parsed.providers, knownGeo, !!opts.skipGeo);
  log(`[legal-aid] geo: ${geo.needed} postcodes needed, ${geo.resolved} resolved, ${geo.unresolved} unresolved`);

  // ---- 7. Listings that the new directory edition produces
  const fresh: Listing[] = dedupeListings(
    parsed.providers.flatMap((p) => {
      const c = geo.coords.get(p.postcode);
      return providerToListings({ ...p, latitude: c?.latitude ?? null, longitude: c?.longitude ?? null }, monthLabel(refreshed));
    }),
  );
  const bySubcategory: Record<string, number> = {};
  for (const l of fresh) bySubcategory[l.subcategory] = (bySubcategory[l.subcategory] ?? 0) + 1;
  const vsSnapshot = diffAgainstSnapshot(fresh, readSnapshot());

  // ---- 8. Index baseline (read-only)
  const client = opts.skipIndex ? null : buildTypesenseListingsClientFromEnv({ connectionTimeoutSeconds: 120 });
  let existingIds: string[] | null = null;
  if (client) {
    try { existingIds = await existingIndexIds(client); } catch (e) { warnings.push(`could not read the Typesense baseline: ${e instanceof Error ? e.message.split("\n")[0] : e}`); }
  }
  const freshDocIds = new Set(fresh.map((l) => `legal_aid:${l.id}`));
  const staleIds = existingIds ? existingIds.filter((id) => !freshDocIds.has(id)) : [];

  const base: ImportSummary = {
    dryRun: opts.dryRun,
    status: opts.dryRun ? "dry_run" : "success",
    source: { url: sourceUrl, filename, sha256: sha, month, refreshedOn: refreshed, monthLabel: monthLabel(refreshed) },
    rowsParsed: parsed.providers.length,
    byKind: {
      office: parsed.providers.filter((p) => p.kind === "office").length,
      outreach: parsed.providers.filter((p) => p.kind === "outreach").length,
    },
    providers: { added, updated, unchanged, reactivated, inactivated: toInactivate.length, activeAfter: parsed.providers.length },
    baseline: tableMissing ? "empty (table not migrated yet)" : "database",
    listings: {
      total: fresh.length,
      bySubcategory,
      withPhone: fresh.filter((l) => l.phone).length,
      withAddress: fresh.filter((l) => l.address).length,
      withCoords: fresh.filter((l) => l.latitude != null).length,
      vsSnapshot,
    },
    index: { attempted: false, existingDocs: existingIds?.length ?? null, upserted: 0, deleted: 0, wouldDelete: existingIds ? staleIds.length : null, wouldUpsert: fresh.length },
    geo: { postcodesNeeded: geo.needed, resolved: geo.resolved, unresolved: geo.unresolved },
    unknownCategories: parsed.stats.unknownCategories,
    warnings,
  };

  const snapshotMeta = { url: sourceUrl, filename, sha, month, refreshedOn: refreshed, sheetRows: parsed.stats.sheetRows };

  if (opts.dryRun) {
    if (opts.writeSnapshot) { writeSnapshotFiles(fresh, snapshotMeta); log("[legal-aid] snapshot files rewritten (dry-run: DB and index untouched)"); }
    return base;
  }

  // ---- 9. Apply
  const run = await prisma.legalAidImportRun.create({ data: { sourceUrl, sourceFilename: filename, sourceSha256: sha, sourceMonth: month, rowsParsed: parsed.providers.length } });
  try {
    const now = new Date();
    const data = (x: { p: GovProvider; hash: string }) => {
      const c = geo.coords.get(x.p.postcode);
      return {
        kind: x.p.kind,
        name: x.p.name,
        addressLines: x.p.addressLines,
        city: x.p.city || null,
        county: x.p.county || null,
        postcode: x.p.postcode,
        phone: x.p.phone || null,
        latitude: c?.latitude ?? null,
        longitude: c?.longitude ?? null,
        govCategories: x.p.govCategories,
        subcategories: subcategoriesFor(x.p).map((s) => s.slug),
        parentOfficeKey: x.p.parentKey ?? null,
        active: true,
        inactivatedAt: null,
        contentHash: x.hash,
        lastSeenMonth: month,
        lastSeenAt: now,
      };
    };
    await prisma.$transaction(
      async (tx) => {
        for (const part of chunk(toCreate, 500)) {
          await tx.legalAidProvider.createMany({ data: part.map((x) => ({ officeKey: x.p.key, ...data(x) })), skipDuplicates: true });
        }
        for (const x of toUpdate) {
          await tx.legalAidProvider.update({ where: { officeKey: x.p.key }, data: data(x) });
        }
        for (const part of chunk(toTouch, 1000)) {
          await tx.legalAidProvider.updateMany({ where: { officeKey: { in: part } }, data: { lastSeenMonth: month, lastSeenAt: now } });
        }
        for (const part of chunk(toInactivate, 1000)) {
          await tx.legalAidProvider.updateMany({ where: { officeKey: { in: part } }, data: { active: false, inactivatedAt: now } });
        }
      },
      { timeout: 180_000, maxWait: 30_000 },
    );
    // Fill geo for unchanged rows that never had coordinates (e.g. earlier --skip-geo run).
    if (!opts.skipGeo) {
      for (const [pcode, c] of geo.coords) {
        if (knownGeo.has(pcode)) continue;
        await prisma.legalAidProvider.updateMany({ where: { postcode: pcode, latitude: null }, data: { latitude: c.latitude, longitude: c.longitude } });
      }
    }

    // Listings come from the DB's active rows: what the DB says is what search serves.
    const activeRows = await prisma.legalAidProvider.findMany({ where: { active: true } });
    const activeListings = dedupeListings(activeRows.flatMap((r) => providerToListings(rowToListingSource(r), monthLabel(`${r.lastSeenMonth}-01`))));
    base.providers.activeAfter = activeRows.length;
    if (opts.writeSnapshot) { writeSnapshotFiles(activeListings, snapshotMeta); log("[legal-aid] snapshot files rewritten"); }

    if (client) {
      base.index.attempted = true;
      const stats = await syncLegalEntitiesToTypesense("legal_aid", { legalAidListings: activeListings });
      if (stats.errors.length) throw new Error(`Typesense import errors: ${stats.errors.slice(0, 3).join("; ")}`);
      base.index.upserted = stats.documentsUpserted;
      const activeDocIds = new Set(activeListings.map((l) => `legal_aid:${l.id}`));
      const current = await existingIndexIds(client);
      const toDelete = current.filter((id) => !activeDocIds.has(id));
      let deleted = 0;
      for (const part of chunk(toDelete, 100)) {
        const res = await client.collections(LEGAL_ENTITIES_COLLECTION).documents().delete({ filter_by: `id:=[${part.map((i) => `\`${i}\``).join(",")}]` });
        deleted += Number((res as { num_deleted?: number }).num_deleted ?? 0);
      }
      base.index.deleted = deleted;
      base.index.existingDocs = current.length;
      base.index.wouldDelete = null;
    }

    await prisma.legalAidImportRun.update({
      where: { id: run.id },
      data: { status: "success", finishedAt: new Date(), added, updated, unchanged, reactivated, inactivated: toInactivate.length, activeTotal: base.providers.activeAfter, indexUpserted: base.index.upserted, indexDeleted: base.index.deleted },
    });
    return base;
  } catch (e) {
    await prisma.legalAidImportRun.update({ where: { id: run.id }, data: { status: "failed", finishedAt: new Date(), error: (e instanceof Error ? e.message : String(e)).slice(0, 2000) } }).catch(() => {});
    throw e;
  }
}
