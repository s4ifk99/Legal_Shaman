import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { SELF_DRIVING_ACK_VERSION, isCaseMode } from "@/lib/case-manager/config";
import { canChooseMode } from "@/lib/case-manager/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST { mode, selfDrivingAck?, paused? } — switch mode any time, or pause/resume the agent. */
export async function POST(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const mc = await accountsPrisma.managedCase.findFirst({ where: { id, userId: user.id }, include: { authorities: { orderBy: { signedAt: "desc" }, take: 1 } } });
  if (!mc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { mode?: unknown; selfDrivingAck?: boolean; paused?: boolean };
  const now = new Date();

  if (typeof b.paused === "boolean") {
    await accountsPrisma.managedCase.update({ where: { id }, data: { agentPaused: b.paused, agentPausedReason: b.paused ? "paused by client" : null } });
  }
  if (b.mode !== undefined) {
    if (!isCaseMode(b.mode)) return NextResponse.json({ error: "invalid_mode" }, { status: 400 });
    const check = canChooseMode(b.mode, b.selfDrivingAck === true);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    if (b.mode !== mc.mode) {
      await accountsPrisma.managedCase.update({ where: { id }, data: { mode: b.mode, modeChangedAt: now, ...(b.mode === "self_driving" ? { agentPaused: false, agentPausedReason: null } : {}) } });
      const last = mc.authorities[0];
      if (last) {
        // Record the new mode choice against the authority (new row, keeps history).
        const text = last.authorityText + "\nMode changed to " + b.mode + " at " + now.toISOString();
        await accountsPrisma.authority.create({
          data: {
            managedCaseId: id,
            version: last.version,
            consentTextVersion: last.consentTextVersion,
            authorityText: text,
            textHash: createHash("sha256").update(text).digest("hex"),
            signedName: last.signedName,
            servicesConsented: last.servicesConsented as object,
            contactPreference: last.contactPreference,
            mode: b.mode,
            selfDrivingAck: b.mode === "self_driving",
            selfDrivingAckAt: b.mode === "self_driving" ? now : null,
            selfDrivingAckVersion: b.mode === "self_driving" ? SELF_DRIVING_ACK_VERSION : null,
          },
        });
      }
      if (b.mode === "approval") {
        // Unsent automatic drafts now need the client's approval.
        await accountsPrisma.caseMessage.updateMany({
          where: { managedCaseId: id, direction: "out", status: { in: ["draft", "held"] }, approvalStatus: "auto" },
          data: { approvalStatus: "pending", status: "draft", sendAfter: null },
        });
      } else {
        await accountsPrisma.caseMessage.updateMany({
          where: { managedCaseId: id, direction: "out", status: "draft", approvalStatus: "pending", sendAfter: null },
          data: { approvalStatus: "auto", status: "held" },
        });
      }
    }
  }
  return NextResponse.json({ ok: true });
}
