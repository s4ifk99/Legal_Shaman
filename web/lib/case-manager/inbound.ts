import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import { caseManagerFromHeader, parseCaseAddress, serviceReplyAddress, siteUrl, type CaseMode } from "@/lib/case-manager/config";
import { analyseInbound } from "@/lib/case-manager/classify";
import { emailAddressOf, type InboundEmail } from "@/lib/case-manager/inbound-parse";
import { draftReplyToService, relayToClient } from "@/lib/case-manager/outbound";
import { sanitiseMeritsLanguage } from "@/lib/safety/reply-safety";
import { sendCaseMail } from "@/lib/case-manager/mailer";
import { signLink } from "@/lib/case-manager/tokens";

export type InboundOutcome = { ok: boolean; result: string; caseId?: string; messageId?: string };

type Db = typeof accountsPrisma;

/** Match an inbound email to its case (and service, via the per-service address), store, classify, relay or forward. */
export async function handleInboundEmail(mail: InboundEmail, db: Db = accountsPrisma): Promise<InboundOutcome> {
  let parsed: { shortId: string; serviceKey: string | null } | null = null;
  for (const to of mail.to) {
    parsed = parseCaseAddress(to);
    if (parsed) break;
  }
  if (!parsed) return { ok: false, result: "no_case_address" };
  const mc = await db.managedCase.findUnique({
    where: { shortId: parsed.shortId },
    include: { user: { select: { email: true } }, services: true },
  });
  if (!mc) return { ok: false, result: "unknown_case" };

  if (mail.messageId) {
    const dup = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, messageId: mail.messageId, direction: { in: ["in", "from_client"] } } });
    if (dup) return { ok: true, result: "duplicate", caseId: mc.id, messageId: dup.id };
  }

  const from = emailAddressOf(mail.from);

  // The client replying to a relay: forward their words to exactly one service, or ask them which.
  if (from === mc.user.email.toLowerCase()) {
    const target = await resolveClientReplyTarget(mc.id, mc.services, parsed.serviceKey, mail.inReplyTo, db);
    const stored = await db.caseMessage.create({
      data: {
        managedCaseId: mc.id,
        caseServiceId: target?.id ?? null,
        direction: "from_client",
        kind: "reply_to_service",
        status: target ? "received" : "unmatched",
        approvalStatus: "auto",
        fromAddress: from,
        subject: mail.subject,
        body: mail.text,
        messageId: mail.messageId,
        inReplyTo: mail.inReplyTo,
      },
    });
    if (target) {
      await draftReplyToService(mc.id, target.id, stripQuoted(mail.text), db);
      return { ok: true, result: "client_reply_queued", caseId: mc.id, messageId: stored.id };
    }
    await askClientToPickService(mc.id, stored.id, db);
    return { ok: true, result: "client_reply_needs_service", caseId: mc.id, messageId: stored.id };
  }

  // A service reply. Match by the per-service address, then sender email, then thread.
  let svc = parsed.serviceKey ? findServiceByKey(mc.services, parsed.serviceKey) : null;
  if (!svc) svc = mc.services.find((s) => s.email && s.email.toLowerCase() === from) || null;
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

  const pause = (mc.mode as CaseMode) === "self_driving" && flags.length > 0;
  await db.managedCase.update({
    where: { id: mc.id },
    data: {
      status: flags.length > 0 || analysis.classification === "needs_client" ? "waiting_client" : mc.status,
      ...(pause ? { agentPaused: true, agentPausedReason: ("reply flagged: " + flags.join(", ")).slice(0, 255) } : {}),
    },
  });

  await relayToClient(mc.id, svc?.id ?? null, serviceName, { summary: analysis.summary, needsReview: flags.length > 0, safeguarding: analysis.safeguarding }, mail.text, db);
  return { ok: true, result: pause ? "stored_relayed_agent_paused" : "stored_relayed", caseId: mc.id, messageId: stored.id };
}

type Svc = { id: string; name: string; approved: boolean };

/** Service key in the address is the case_services id without its leading "c" (cuid), lower-case. */
export function serviceKeyOf(serviceId: string): string {
  return serviceId.toLowerCase().replace(/^c/, "");
}

export function findServiceByKey<T extends { id: string }>(services: T[], key: string): T | null {
  const k = key.toLowerCase();
  const hits = services.filter((s) => serviceKeyOf(s.id) === k || s.id.toLowerCase() === k);
  return hits.length === 1 ? hits[0] : null;
}

async function resolveClientReplyTarget(
  caseId: string,
  services: Svc[],
  serviceKey: string | null,
  inReplyTo: string | null,
  db: Db,
): Promise<Svc | null> {
  if (serviceKey) return findServiceByKey(services, serviceKey);
  // Plain case address: use the thread if the reply answers one of our messages to the client about one service.
  if (inReplyTo) {
    const parent = await db.caseMessage.findFirst({ where: { managedCaseId: caseId, messageId: inReplyTo } });
    if (parent?.caseServiceId) return services.find((s) => s.id === parent.caseServiceId) || null;
  }
  // Otherwise only if exactly one approved service could be meant.
  const candidates = services.filter((s) => s.approved);
  return candidates.length === 1 ? candidates[0] : null;
}

/** Email the client signed links to choose which service an unmatched reply is for. */
export async function askClientToPickService(caseId: string, messageId: string, db: Db = accountsPrisma): Promise<void> {
  const mc = await db.managedCase.findUnique({ where: { id: caseId }, include: { user: { select: { email: true } }, services: { where: { approved: true } } } });
  const msg = await db.caseMessage.findUnique({ where: { id: messageId } });
  if (!mc || !msg) return;
  const lines = mc.services.map((s) => "- " + s.name + ": " + siteUrl() + "/api/case-manager/link?t=" + encodeURIComponent(signLink({ a: "route", c: mc.id, m: messageId, s: s.id })));
  const text = [
    "Thanks for your reply. We couldn't tell which service it is for, so we haven't sent it anywhere yet.",
    "",
    "Your reply:",
    msg.body.slice(0, 2000),
    "",
    "Choose which service it should go to:",
    ...lines,
    "",
    "Or choose on your case page: " + siteUrl() + "/case-manager/" + mc.id,
  ].join("\n");
  const subject = "Which service is your reply for?";
  const res = await sendCaseMail({ from: caseManagerFromHeader(mc.inboxAddress), to: mc.user.email, subject, text });
  await db.caseMessage.create({
    data: { managedCaseId: mc.id, direction: "to_client", kind: "system", status: res.ok ? "sent" : "blocked", approvalStatus: "auto", toAddress: mc.user.email, subject, body: text, error: res.ok && res.dryRun ? "dry_run" : res.ok ? null : res.error, sentAt: res.ok ? new Date() : null },
  });
}

/** Client picks the service for an unmatched reply (signed link or dashboard). */
export async function routeClientReply(caseId: string, messageId: string, serviceId: string, db: Db = accountsPrisma, userId?: string): Promise<string> {
  const msg = await db.caseMessage.findFirst({ where: { id: messageId, managedCaseId: caseId, direction: "from_client", status: "unmatched", ...(userId ? { managedCase: { userId } } : {}) } });
  if (!msg) return "not_found";
  const svc = await db.caseService.findFirst({ where: { id: serviceId, managedCaseId: caseId, approved: true } });
  if (!svc) return "service_not_found";
  const claimed = await db.caseMessage.updateMany({ where: { id: msg.id, status: "unmatched" }, data: { status: "received", caseServiceId: svc.id } });
  if (!claimed.count) return "already_routed";
  await draftReplyToService(caseId, svc.id, stripQuoted(msg.body), db);
  return "routed";
}

export function stripQuoted(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^On .+ wrote:$/.test(l.trim()) || /^-{3,} ?Original/.test(l.trim()) || /^>/.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim() || text.trim();
}

export { serviceReplyAddress };
