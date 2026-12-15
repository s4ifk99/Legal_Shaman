import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { routeClientReply } from "@/lib/case-manager/inbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST { serviceId } — client picks which service an unmatched reply is for. */
export async function POST(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => ({}))) as { caseId?: string; serviceId?: string };
  if (!b.caseId || !b.serviceId) return NextResponse.json({ error: "service_required" }, { status: 400 });
  const r = await routeClientReply(b.caseId, id, b.serviceId, undefined, user.id);
  return NextResponse.json({ result: r }, { status: r === "routed" ? 200 : 404 });
}
