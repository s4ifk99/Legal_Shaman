import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getInboxThreadForUser } from "@/lib/messages/load-inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ threadId: string }> };

/** GET /api/messages/[threadId] — one conversation, scoped to the signed-in user. */
export async function GET(_req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const { threadId: raw } = await ctx.params;
  const threadId = decodeURIComponent(raw || "").trim();
  if (!threadId) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const thread = await getInboxThreadForUser(user.id, threadId);
  if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ thread });
}
