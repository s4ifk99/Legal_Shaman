import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { decideDraft } from "@/lib/case-manager/outbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST { action: "approve" | "edit" | "reject", body? } */
export async function POST(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; body?: string };
  if (b.action !== "approve" && b.action !== "edit" && b.action !== "reject") return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  if (b.action === "edit" && !b.body?.trim()) return NextResponse.json({ error: "body_required" }, { status: 400 });
  const r = await decideDraft(user.id, id, b.action, b.body);
  const status = r.result === "not_found" ? 404 : r.result.startsWith("not_pending") ? 409 : 200;
  return NextResponse.json(r, { status });
}
