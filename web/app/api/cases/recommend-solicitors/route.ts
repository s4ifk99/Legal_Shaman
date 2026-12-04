import { NextResponse } from "next/server";
import type { DisputeKind } from "@/lib/cases/dispute-context";
import { directoriesCoverNation, nationNotice, resolveNation } from "@/lib/cases/nation";
import {
  matchSolicitorsForCase,
  type SolicitorMatchMode,
} from "@/lib/cases/match-solicitors";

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

const MODES: SolicitorMatchMode[] = ["local", "online", "reviews", "unsure"];

export async function POST(req: Request) {
  // Guests may chat freely; solicitor matches use our SRA index (same as directory).
  let body: {
    kind?: string;
    story?: string;
    mode?: string;
    locationHint?: string;
    legalAidOnly?: boolean;
    nation?: string;
    /** "solicitor" (default) or "mediator" — mediators are only ever returned in mediator mode. */
    providerType?: string;
    /** Optional explicit area of law, e.g. "immigration", "police", "discrimination". */
    area?: string;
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

  const providerType = body.providerType === "mediator" ? "mediator" : "solicitor";
  const kind = (KINDS.includes(body.kind as DisputeKind)
    ? body.kind
    : "general") as DisputeKind;
  const mode = (MODES.includes(body.mode as SolicitorMatchMode)
    ? body.mode
    : "unsure") as SolicitorMatchMode;

  // The SRA register and legal aid directory are England & Wales only. A postcode or place in
  // Scotland / Northern Ireland (or a stored nation) gets a notice, not a list of English firms.
  const nation = resolveNation({
    explicit: body.nation,
    location: body.locationHint,
    story,
  }).nation;
  if (!directoriesCoverNation(nation)) {
    return NextResponse.json({
      solicitors: [],
      ...(providerType === "mediator" ? { mediators: [] } : {}),
      providerType,
      nation,
      notice: nationNotice(nation),
    });
  }

  const result = await matchSolicitorsForCase({
    providerType,
    area: typeof body.area === "string" ? body.area : null,
    nation,
    kind,
    story,
    mode,
    locationHint: body.locationHint || "",
    legalAidOnly: Boolean(body.legalAidOnly),
  });

  return NextResponse.json(result);
}
