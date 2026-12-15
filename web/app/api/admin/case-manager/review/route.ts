import { NextResponse } from "next/server";
import { requireAdminApiRequest } from "@/lib/admin/auth";
import { accountsPrisma } from "@/lib/db/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin review queue: flagged inbound replies. */
export async function GET(req: Request) {
  const denied = await requireAdminApiRequest(req);
  if (denied) return denied;
  const items = await accountsPrisma.caseMessage.findMany({
    where: { needsReview: true, reviewedAt: null },
    orderBy: { createdAt: "asc" },
    take: 100,
    include: { managedCase: { select: { id: true, title: true, mode: true, agentPaused: true, shortId: true } }, caseService: { select: { name: true } } },
  });
  return NextResponse.json({ items });
}

/** POST { messageId, resumeAgent?: boolean } mark reviewed. */
export async function POST(req: Request) {
  const denied = await requireAdminApiRequest(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { messageId?: string; resumeAgent?: boolean };
  if (!b.messageId) return NextResponse.json({ error: "message_required" }, { status: 400 });
  const msg = await accountsPrisma.caseMessage.update({ where: { id: b.messageId }, data: { reviewedAt: new Date() } });
  if (b.resumeAgent) {
    await accountsPrisma.managedCase.update({ where: { id: msg.managedCaseId }, data: { agentPaused: false, agentPausedReason: null } });
  }
  return NextResponse.json({ ok: true });
}
