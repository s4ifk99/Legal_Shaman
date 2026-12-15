import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import { sanitiseMeritsLanguage } from "@/lib/safety/reply-safety";
import type { CaseMode } from "@/lib/case-manager/config";
import { initialDraftState, workingDaysBetween } from "@/lib/case-manager/rules";
import { followUpEmail, notifyClientOfDraft } from "@/lib/case-manager/outbound";

/** Daily: draft a chase after 3 working days, a second after 7, then mark unresponsive. */
export async function runFollowUpTick(db: typeof accountsPrisma = accountsPrisma, now = new Date()) {
  const services = await db.caseService.findMany({
    where: { status: "sent", approved: true, lastContactAt: { not: null }, managedCase: { status: { in: ["active", "waiting_client"] } } },
    include: { managedCase: true, messages: { where: { direction: "out" }, orderBy: { createdAt: "desc" } } },
    take: 500,
  });
  const out: { serviceId: string; result: string }[] = [];
  for (const s of services) {
    const days = workingDaysBetween(s.lastContactAt!, now);
    const pending = s.messages.some((m) => ["draft", "held", "sending"].includes(m.status));
    if (pending) continue;
    if (s.followUpsSent >= 2) {
      if (days >= 5) {
        await db.caseService.update({ where: { id: s.id }, data: { status: "unresponsive" } });
        out.push({ serviceId: s.id, result: "unresponsive" });
      }
      continue;
    }
    const due = s.followUpsSent === 0 ? days >= 3 : days >= 4;
    if (!due) continue;
    const original = s.messages.find((m) => m.kind === "enquiry") || s.messages[0];
    if (!original || !s.email) continue;
    const t = followUpEmail({ shortId: s.managedCase.shortId, serviceName: s.name, originalSubject: original.subject, followUpNumber: s.followUpsSent + 1 });
    const init = initialDraftState(s.managedCase.mode as CaseMode, "follow_up", false, now);
    const msg = await db.caseMessage.create({
      data: {
        managedCaseId: s.managedCaseId,
        caseServiceId: s.id,
        direction: "out",
        kind: "follow_up",
        status: init.status,
        approvalStatus: init.approvalStatus,
        fromAddress: s.managedCase.inboxAddress,
        toAddress: s.email,
        subject: t.subject,
        body: sanitiseMeritsLanguage(t.body),
        inReplyTo: original.messageId,
      },
    });
    await db.caseService.update({ where: { id: s.id }, data: { followUpsSent: { increment: 1 } } });
    await notifyClientOfDraft(msg.id, db);
    out.push({ serviceId: s.id, result: "follow_up_drafted" });
  }
  return out;
}
