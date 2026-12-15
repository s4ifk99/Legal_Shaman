import { NextResponse } from "next/server";
import { cronSecretOk } from "@/lib/case-manager/config";
import { runOutboundTick } from "@/lib/case-manager/outbound";
import { runFollowUpTick } from "@/lib/case-manager/followups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Worker tick (systemd timer every 5 min): follow-ups, due sends, 15-minute holds, 48h approval reminders. */
export async function POST(req: Request) {
  if (!cronSecretOk(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const followUps = new URL(req.url).searchParams.get("followups") !== "0" ? await runFollowUpTick() : [];
  const outbound = await runOutboundTick();
  return NextResponse.json({ followUps, outbound });
}
