import { NextResponse } from "next/server";

import { requireSearchAuthResponse } from "@/lib/auth/require-search-auth";
import { coherenceDatabaseUrl } from "@/lib/coherence/config";
import { coherenceApiGuard } from "@/lib/coherence/server/guard";
import { sraQuery } from "@/lib/coherence/server/sra-db";
import {
  resolveSraSearchFlags,
  postcodePrefixesForLocation,
} from "@/lib/coherence/sraQuery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ProviderHit {
  sraId: string;
  name: string;
  city: string;
  postcode: string;
  phone: string;
  website: string;
  profileUrl: string;
  workArea: string;
  score: number;
}

export async function GET(req: Request) {
  const authBlock = await requireSearchAuthResponse();
  if (authBlock) return authBlock;

  const blocked = coherenceApiGuard();
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  const location = (searchParams.get("location") || "").trim();
  const matter = (searchParams.get("matter") || "").trim();
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(20, Math.max(5, parseInt(searchParams.get("limit") || "10", 10)));
  const offset = (page - 1) * limit;

  if (!coherenceDatabaseUrl()) {
    return NextResponse.json({
      providers: [],
      error: "directory_unavailable",
      emptyReason: "unavailable",
    });
  }

  try {
    const flags = resolveSraSearchFlags({
      matterType: matter || "unknown",
    });

    const london = /\blondon\b/i.test(location);
    const countyPrefixes = postcodePrefixesForLocation(location);
    const cityNeedle =
      countyPrefixes.length > 1 || (countyPrefixes.length === 1 && !/^[A-Z]{1,2}\d/i.test(location.trim()))
        ? ""
        : location.replace(/[^a-zA-Z\s]/g, " ").trim();
    const postcodeArea =
      countyPrefixes.length > 0
        ? countyPrefixes.join("|")
        : location.toUpperCase().match(/\b([A-Z]{1,2}\d{1,2}[A-Z]?)\b/)?.[1] || null;

    const minScore = 10;

    // Build a scoring query based on matter type and location
    const sql = `
      SELECT * FROM (
        SELECT
          sra_id,
          COALESCE(NULLIF(display_name, ''), NULLIF(business_name, ''), NULLIF(organisation_name, ''), 'SRA organisation') AS name,
          COALESCE(city, '') AS city,
          COALESCE(postcode, '') AS postcode,
          COALESCE(phone, '') AS phone,
          COALESCE(website, '') AS website,
          COALESCE(sra_profile_url, '') AS profile_url,
          COALESCE(work_area::text, '') AS work_area,
          (
            CASE WHEN $1::boolean AND $4::text <> '' AND city ILIKE '%' || $4 || '%' THEN 12 ELSE 0 END
            + CASE WHEN $2::text IS NOT NULL AND $2::text <> '' AND upper(postcode) ~ ('^(' || $2 || ')[0-9A-Z]?') THEN 18 ELSE 0 END
            + CASE WHEN $3::boolean AND postcode ~* '^(E|EC|N|NW|SE|SW|W|WC)[0-9]' THEN 12 ELSE 0 END
            + CASE WHEN $3::boolean AND postcode ~* '^(BR|CR|DA|EN|HA|IG|KT|RM|SM|TW|UB|WD)[0-9]' THEN 8 ELSE 0 END
            + CASE WHEN COALESCE(phone, '') <> '' THEN 8 ELSE 0 END
            + CASE WHEN COALESCE(website, '') <> '' THEN 6 ELSE 0 END
            + CASE WHEN authorisation_status IS NULL OR authorisation_status ILIKE '%authoris%' THEN 1 ELSE 0 END
          )::int AS score
        FROM sra_organisations
        WHERE
          ($1::boolean AND $4::text <> '' AND city ILIKE '%' || $4 || '%')
          OR ($2::text IS NOT NULL AND $2::text <> '' AND upper(postcode) ~ ('^(' || $2 || ')[0-9A-Z]?'))
          OR ($3::boolean)
      ) ranked
      WHERE score >= $5::int
      ORDER BY score DESC,
        CASE WHEN COALESCE(phone, '') <> '' THEN 0 ELSE 1 END,
        name ASC
      LIMIT $6 OFFSET $7
    `;

    const result = await sraQuery<{ rows: Record<string, unknown>[] }>(sql, [
      Boolean(cityNeedle),
      postcodeArea,
      london,
      london ? "" : cityNeedle.slice(0, 40),
      minScore,
      limit,
      offset,
    ]);

    const providers: ProviderHit[] = result.rows.map((r) => ({
      sraId: String(r.sra_id || ""),
      name: String(r.name || ""),
      city: String(r.city || ""),
      postcode: String(r.postcode || ""),
      phone: String(r.phone || ""),
      website: String(r.website || ""),
      profileUrl: String(r.profile_url || ""),
      workArea: String(r.work_area || ""),
      score: Number(r.score) || 0,
    }));

    return NextResponse.json({
      providers,
      page,
      limit,
      hasMore: providers.length === limit,
      emptyReason: providers.length ? undefined : "no_matches",
    });
  } catch (err) {
    return NextResponse.json(
      {
        providers: [],
        error: err instanceof Error ? err.message : "search failed",
        emptyReason: "unavailable",
      },
      { status: 500 },
    );
  }
}
