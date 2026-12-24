import { NextResponse } from "next/server";

import type { DisputeKind } from "@/lib/cases/dispute-context";
import { directoriesCoverNation, nationNotice, resolveNation } from "@/lib/cases/nation";
import { matchDirectAccessBarristers } from "@/lib/direct-access/match";
import { resolveSraSearchFlags } from "@/lib/coherence/sraQuery";

const KINDS: DisputeKind[] = [
  "divorce",
  "housing",
  "employment",
  "consumer",
  "debt",
  "neighbour",
  "benefits",
  "general",
];

/**
 * Ask the Shaman: live Direct Access (Public Access) barrister matches.
 * England & Wales only (BSB register). Always surface free advice alongside in the UI.
 */
export async function POST(req: Request) {
  let body: {
    kind?: string;
    story?: string;
    locationHint?: string;
    nation?: string;
    area?: string;
    preferConductOfLitigation?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const story = String(body.story || "").trim();
  if (!story) {
    return NextResponse.json({ error: "Story required" }, { status: 400 });
  }

  const kind = (KINDS.includes(body.kind as DisputeKind)
    ? body.kind
    : "general") as DisputeKind;

  const nation = resolveNation({
    explicit: body.nation,
    location: body.locationHint,
    story,
  }).nation;
  if (!directoriesCoverNation(nation)) {
    return NextResponse.json({
      barristers: [],
      nation,
      notice: nationNotice(nation),
    });
  }

  const matterFromArea =
    typeof body.area === "string" && body.area.trim()
      ? body.area.trim().toLowerCase()
      : null;
  const matterType =
    matterFromArea ||
    (kind === "divorce"
      ? "family"
      : kind === "benefits"
        ? "other"
        : kind === "neighbour"
          ? "other"
          : kind === "general"
            ? "unknown"
            : kind);

  const flags = resolveSraSearchFlags({
    matterType,
    query: story.slice(0, 500),
    wantFamily: kind === "divorce" ? true : undefined,
    wantHousing: kind === "housing" ? true : undefined,
    wantEmployment: kind === "employment" ? true : undefined,
    wantConsumer: kind === "consumer" ? true : undefined,
    wantDebt: kind === "debt" ? true : undefined,
    wantLitigation: kind === "neighbour" || kind === "general" ? true : undefined,
  });

  const hits = matchDirectAccessBarristers(
    {
      kind,
      flags,
      locationHint: body.locationHint || "",
      preferConductOfLitigation: Boolean(body.preferConductOfLitigation),
    },
    8,
  );

  return NextResponse.json({
    barristers: hits,
    nation,
    locationNotice: body.locationHint?.trim()
      ? null
      : "Add a town or postcode to prefer chambers nearer you.",
  });
}
