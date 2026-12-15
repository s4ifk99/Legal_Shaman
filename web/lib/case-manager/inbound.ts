import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import { shortIdFromAddress, type CaseMode } from "@/lib/case-manager/config";
import { analyseInbound } from "@/lib/case-manager/classify";
import { emailAddressOf, type InboundEmail } from "@/lib/case-manager/inbound-parse";
import { draftReplyToService, relayToClient } from "@/lib/case-manager/outbound";
import { sanitiseMeritsLanguage } from "@/lib/safety/reply-safety";

export type InboundOutcome = { ok: boolean; result: string; caseId?: string; messageId?: string };

/** Match an inbound email to its case by the case address, store, classify, relay or forward. */
export async function handleInboundEmail(mail: InboundEmail, db: typeof accountsPrisma = accountsPrisma): Promise<InboundOutcome> {
  let shortId: string | null = null;
  for (const to of mail.to) {
    shortId = shortIdFromAddress(to);
    if (shortId) break;
  }
  if (!shortId) return { ok: false, result: "no_case_address" };
  const mc = await db.managedCase.findUnique({
    where: { shortId },
    include: { user: { select: { email: true } }, services: true },
  });
  if (!mc) return { ok: false, result: "unknown_case" };

  if (mail.messageId) {
    const dup = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, messageId: mail.messageId, direction: { in: ["in", "from_client"] } } });
    if (dup) return { ok: true, result: "duplicate", caseId: mc.id, messageId: dup.id };
  }

  const from = emailAddressOf(mail.from);
  const now = new Date();

  // The client replying to a relay: forward their words to the service (Approval mode: as a draft).
  if (from === mc.user.email.toLowerCase()) {
    const lastRelay = await db.caseMessage.findFirst({
      where: { managedCaseId: mc.id, direction: "in" },
      orderBy: { createdAt: "desc" },
    });
    const stored = await db.caseMessage.create({
      data: {
        managedCaseId: mc.id,
        caseServiceId: lastRelay?.caseServiceId ?? null,
        direction: "from_client",
        kind: "reply_to_service",
        status: "received",
        approvalStatus: "auto",
        fromAddress: from,
        subject: mail.subject,
        body: mail.text,
        messageId: mail.messageId,
        inReplyTo: mail.inReplyTo,
      },
    });
    if (lastRelay?.caseServiceId) {
      await draftReplyToService(mc.id, lastRelay.caseServiceId, stripQuoted(mail.text), db);
      return { ok: true, result: "client_reply_queued", caseId: mc.id, messageId: stored.id };
    }
    return { ok: true, result: "client_reply_no_thread", caseId: mc.id, messageId: stored.id };
  }

  // A service reply. Match the service by sender email, then by thread.
  let svc = mc.services.find((s) => s.email && s.email.toLowerCase() === from) || null;
  if (!svc && mail.inReplyTo) {
    const parent = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, messageId: mail.inReplyTo } });
    if (parent?.caseServiceId) svc = mc.services.find((s) => s.id === parent.caseServiceId) || null;
  }
  const serviceName = svc?.name || from;
  const analysis = await analyseInbound({ subject: mail.subject, text: mail.text, serviceName });
  const flags = [...analysis.flags];
  if (!svc) flags.push("unknown_sender");

  const stored = await db.caseMessage.create({
    data: {
      managedCaseId: mc.id,
      caseServiceId: svc?.id ?? null,
      direction: "in",
      kind: "reply_to_service",
      status: "received",
      approvalStatus: "auto",
      fromAddress: from,
      toAddress: mc.inboxAddress,
      subject: mail.subject.slice(0, 998),
      body: mail.text,
      messageId: mail.messageId,
      inReplyTo: mail.inReplyTo,
      rawRef: mail.providerId,
      aiSummary: sanitiseMeritsLanguage(analysis.summary),
      classification: analysis.classification,
      confidence: analysis.confidence,
      extracted: { appointment: analysis.appointmentText, cost: analysis.costQuote, attachments: mail.attachments, source: analysis.source },
      needsReview: flags.length > 0,
      reviewReasons: flags,
    },
  });

  if (svc) {
    const status =
      analysis.classification === "appointment_offered" ? "appointment_offered" : analysis.classification === "declined" ? "declined" : "replied";
    await db.caseService.update({
      where: { id: svc.id },
      data: {
        status,
        ...(analysis.costQuote ? { costQuote: analysis.costQuote } : {}),
        ...(analysis.appointmentText ? { appointmentText: analysis.appointmentText } : {}),
      },
    });
  }

  // Self Driving: flagged replies pause the agent until the client or admin clears them.
  const pause = (mc.mode as CaseMode) === "self_driving" && flags.length > 0;
  await db.managedCase.update({
    where: { id: mc.id },
    data: {
      status: flags.length > 0 || analysis.classification === "needs_client" ? "waiting_client" : mc.status,
      ...(pause ? { agentPaused: true, agentPausedReason: ("reply flagged: " + flags.join(", ")).slice(0, 255) } : {}),
    },
  });

  await relayToClient(mc.id, svc?.id ?? null, serviceName, { summary: analysis.summary, needsReview: flags.length > 0, safeguarding: analysis.safeguarding }, mail.text, db);
  void now;
  return { ok: true, result: pause ? "stored_relayed_agent_paused" : "stored_relayed", caseId: mc.id, messageId: stored.id };
}

function stripQuoted(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^On .+ wrote:$/.test(l.trim()) || /^-{3,} ?Original/.test(l.trim()) || /^>/.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim() || text.trim();
}
