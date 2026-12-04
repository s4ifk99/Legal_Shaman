import "server-only";

import { LEGAL_ENTITIES_COLLECTION, typesenseConfigured } from "@/lib/search-index/config";
import { buildTypesenseListingsClientFromEnv } from "@/lib/search/typesense-listings-client";
import { buildNearbyFilter, type NearbySearchFn } from "@/lib/solicitors/nearby";
import type { RawDoc } from "@/lib/solicitors/admissibility";

const INCLUDE_FIELDS = [
  "id",
  "title",
  "displayName",
  "entityType",
  "sraId",
  "exactSraId",
  "searchText",
  "practiceAreas",
  "categories",
  "city",
  "postcode",
  "exactPostcode",
  "country",
  "locationPoint",
  "phone",
  "email",
  "website",
  "profileUrl",
  "contactPageUrl",
  "legalAid",
  "rating",
  "reviewCount",
  "fundingCapabilities",
].join(",");

/** Thrown when the search index can't be reached, so callers can say "unavailable", not "no firms". */
export class NearbySearchUnavailable extends Error {
  constructor() {
    super("firm search index unavailable");
  }
}

/** Production search: geo-filtered, practice-area-filtered, nearest first. */
export const typesenseNearbySearch: NearbySearchFn = async (args) => {
  if (!typesenseConfigured()) throw new NearbySearchUnavailable();
  const client = buildTypesenseListingsClientFromEnv();
  if (!client) throw new NearbySearchUnavailable();
  try {
    const res = await client
      .collections(LEGAL_ENTITIES_COLLECTION)
      .documents()
      .search({
        q: args.titleQuery || "*",
        query_by: "title",
        ...(args.titleQuery ? { num_typos: 0, prefix: true } : {}),
        filter_by: buildNearbyFilter(args),
        sort_by: `locationPoint(${args.lat.toFixed(5)}, ${args.lng.toFixed(5)}, precision: 0.5 mi):asc`,
        per_page: args.perPage,
        include_fields: INCLUDE_FIELDS,
      });
    return ((res as { hits?: { document: RawDoc }[] }).hits ?? []).map((h) => h.document);
  } catch (e) {
    console.warn("[nearby-typesense]", e instanceof Error ? e.message : e);
    throw new NearbySearchUnavailable();
  }
};
