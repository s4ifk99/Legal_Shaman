import { NextResponse } from "next/server";

import type { MatterType } from "@/lib/coherence/types";
import { matchDirectAccessBarristers } from "@/lib/direct-access/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MatchBody = {
  matterType?: string;
  locationHint?: string;
  locationNation?: string;
  kind?: string;
  limit?: number;
  areas?: string[];
};

/**
 * Matching Help / client: Direct Access barristers by practice area + location.
 * Public BSB-derived snapshot; always pair results with free advice in the UI.
 */
export async function POST(req: Request) {
  let body: MatchBody = {};
  try {
    body = (await req.json()) as MatchBody;
  } catch {
    body = {};
  }

  const matterType = (String(body.matterType || "unknown").trim() ||
    "unknown") as MatterType;
  const locationHint = String(body.locationHint || "").trim();
  const limitRaw = Number(body.limit);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.floor(limitRaw), 1), 10)
    : 5;
  const areas = Array.isArray(body.areas)
    ? body.areas.map((a) => String(a).trim()).filter(Boolean)
    : undefined;

  const barristers = matchDirectAccessBarristers(
    {
      matterType,
      locationHint,
      areas,
      kind: body.kind as never,
    },
    limit,
  );

  return NextResponse.json({ barristers });
}
