import { NextResponse } from "next/server";

import { requireSearchAuthResponse } from "@/lib/auth/require-search-auth";
import type { MatterType, UkNation } from "@/lib/coherence/types";
import { matchOrganicPartners } from "@/lib/organic-partners/server-match";
import { organicPartnerPublic } from "@/lib/organic-partners/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MatchBody = {
  matterType?: string;
  locationHint?: string;
  locationNation?: string;
  limit?: number;
};

/**
 * Matching Help: return active organic referral partners for practice area + location.
 * Hidden when ORGANIC_PARTNER_PUBLIC is not true (empty partners list).
 */
export async function POST(req: Request) {
  const authBlock = await requireSearchAuthResponse();
  if (authBlock) return authBlock;

  if (!organicPartnerPublic()) {
    return NextResponse.json({ partners: [] });
  }

  let body: MatchBody = {};
  try {
    body = (await req.json()) as MatchBody;
  } catch {
    body = {};
  }

  const matterType = (String(body.matterType || "unknown").trim() || "unknown") as MatterType;
  const locationHint = String(body.locationHint || "").trim();
  const locationNation = String(body.locationNation || "").trim() as UkNation | "";
  const limitRaw = Number(body.limit);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 10) : 5;

  const partners = await matchOrganicPartners(
    {
      matterType,
      locationHint,
      locationNation: locationNation || undefined,
    },
    limit,
  );

  return NextResponse.json({ partners });
}
