import "server-only";
import { randomBytes } from "node:crypto";
import { accountsPrisma } from "@/lib/db/accounts";
import { sanitiseMeritsLanguage } from "@/lib/safety/reply-safety";
import { hasCaseManagerAccess } from "@/lib/case-manager/billing";
import { inboxAddressFor, serviceReplyAddress, siteUrl, type CaseMode } from "@/lib/case-manager/config";
import { checkSend, initialDraftState, type OutboundKind } from "@/lib/case-manager/rules";
import { agentCopyEmail, approvalRequestEmail, enquiryEmail, followUpEmail, relayEmail, SAFEGUARDING_NOTE } from "@/lib/case-manager/templates";
import { sendCaseMail } from "@/lib/case-manager/mailer";
import { signLink } from "@/lib/case-manager/tokens";

type Db = typeof accountsPrisma;

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const dayAgo = (now: Date) => new Date(now.getTime() - 24 * 3600 * 1000);

function caseUrl(caseId: string) {
  return siteUrl() + "/case-manager/" + caseId;
}
function actionUrl(token: string) {
  return siteUrl() + "/api/case-manager/link?t=" + encodeURIComponent(token);
}
/** From display: "<Client first name> (via Legal Shaman)". */
function clientFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/).filter(Boolean)[0];
  return first || "Client";
}

function fromHeader(clientName: string, inbox: string) {
  return '"' + clientFirstName(clientName).replace(/"/g, "") + ' (via Legal Shaman)" <' + inbox + ">";
}

export function newShortId(): string {
  return randomBytes(6).toString("hex").slice(0, 10);
}

/** Create outbound drafts for every approved service that takes email. Idempotent. */
export async function draftEnquiries(caseId: string, db: Db = accountsPrisma): Promise<{ drafted: number; howToBook: number }> {
  const mc = await db.managedCase.findUnique({
    where: { id: caseId },
    include: { services: true, authorities: { take: 1 }, user: { select: { name: true, email: true } }, messages: { where: { direction: "out", kind: "enquiry" } } },
  });
  if (!mc || !mc.authorities.length) return { drafted: 0, howToBook: 0 };
  const mode = mc.mode as CaseMode;
  const now = new Date();
  let drafted = 0;
  let howToBook = 0;
  const profiles = await db.serviceProfile.findMany({ where: { providerRef: { in: mc.services.map((s) => s.providerRef) } } });
  for (const s of mc.services) {
    if (!s.approved) continue;
    const prof = profiles.find((x) => x.providerRef === s.providerRef);
    const profileSaysNoEmail = Boolean(prof && (prof.acceptsEmail === false || ((prof.bookingMethod === "online_form" || prof.bookingMethod === "phone" || prof.bookingMethod === "walk_in") && !prof.email)));
    if (!s.email || profileSaysNoEmail || s.bookingMethod === "phone" || s.bookingMethod === "online_form" || s.bookingMethod === "walk_in") {
      if (s.status === "queued") {
        await db.caseService.update({ where: { id: s.id }, data: { status: "how_to_book" } });
        howToBook++;
      }
      continue;
    }
    if (mc.messages.some((m) => m.caseServiceId === s.id && m.status !== "cancelled" && m.status !== "failed")) continue;
    const t = enquiryEmail({
      shortId: mc.shortId,
      serviceName: s.name,
      clientName: mc.user.name,
      area: mc.area,
      town: mc.town,
      caseSummaryText: mc.caseSummaryText,
      availability: mc.availability,
      contactPreference: mc.contactPreference,
      clientEmail: mc.user.email,
    });
    const init = initialDraftState(mode, "enquiry", true, now);
    const msg = await db.caseMessage.create({
      data: {
        managedCaseId: mc.id,
        caseServiceId: s.id,
        direction: "out",
        kind: "enquiry",
        status: init.status,
        approvalStatus: init.approvalStatus,
        sendAfter: init.sendAfter,
        fromAddress: mc.inboxAddress,
        toAddress: s.email,
        subject: t.subject,
        body: sanitiseMeritsLanguage(t.body),
      },
    });
    drafted++;
    await notifyClientOfDraft(msg.id, db);
  }
  return { drafted, howToBook };
}

/** Tell the client about a draft (Approval) or a held first contact (Self Driving). */
export async function notifyClientOfDraft(messageId: string, db: Db = accountsPrisma): Promise<void> {
  const msg = await db.caseMessage.findUnique({
    where: { id: messageId },
    include: { caseService: true, managedCase: { include: { user: { select: { email: true } } } } },
  });
  if (!msg || !msg.caseService) return;
  const mc = msg.managedCase;
  const client = mc.user.email;
  let mail: { subject: string; text: string } | null = null;
  let kind = "approval_request";
  if (mc.mode === "approval" && msg.approvalStatus === "pending") {
    mail = approvalRequestEmail({
      serviceName: msg.caseService.name,
      subject: msg.subject,
      body: msg.body,
      reviewUrl: caseUrl(mc.id) + "#msg-" + msg.id,
    });
  } else if (mc.mode === "self_driving" && msg.sendAfter) {
    kind = "agent_copy";
    mail = agentCopyEmail({
      serviceName: msg.caseService.name,
      subject: msg.subject,
      body: msg.body,
      heldUntil: msg.sendAfter,
      pauseUrl: actionUrl(signLink({ a: "pause", c: mc.id })),
      caseUrl: caseUrl(mc.id),
    });
  }
  if (!mail) return;
  const res = await sendCaseMail({ from: "Legal Shaman Case Manager <" + mc.inboxAddress + ">", to: client, subject: mail.subject, text: mail.text, replyTo: mc.inboxAddress });
  await db.caseMessage.create({
    data: {
      managedCaseId: mc.id,
      caseServiceId: msg.caseServiceId,
      direction: "to_client",
      kind,
      status: res.ok ? "sent" : "blocked",
      approvalStatus: "auto",
      toAddress: client,
      subject: mail.subject,
      body: mail.text,
      error: res.ok ? (res.dryRun ? "dry_run" : null) : res.error,
      sentAt: res.ok ? new Date() : null,
    },
  });
}

export type ProcessResult = { id: string; result: string };

/** Try to send one outbound message, applying mode guardrails and caps. */
export async function processOutbound(messageId: string, db: Db = accountsPrisma, now = new Date()): Promise<ProcessResult> {
  const msg = await db.caseMessage.findUnique({
    where: { id: messageId },
    include: { caseService: true, managedCase: { include: { authorities: { take: 1 }, user: { select: { name: true, email: true } } } } },
  });
  if (!msg || msg.direction !== "out") return { id: messageId, result: "not_outbound" };
  if (!["draft", "held"].includes(msg.status)) return { id: messageId, result: "not_pending:" + msg.status };
  const mc = msg.managedCase;
  const svc = msg.caseService;
  if (!svc) return { id: messageId, result: "no_service" };

  const ms = monthStart(now);
  const sentThisMonth = await db.caseMessage.findMany({
    where: { managedCaseId: mc.id, direction: "out", status: "sent", sentAt: { gte: ms } },
    select: { caseServiceId: true },
  });
  const contacted = new Set(sentThisMonth.map((m) => m.caseServiceId).filter(Boolean));
  const [toServiceDay, enquiriesDay] = await Promise.all([
    db.caseMessage.count({ where: { managedCaseId: mc.id, caseServiceId: svc.id, direction: "out", status: "sent", sentAt: { gte: dayAgo(now) } } }),
    svc.email
      ? db.caseMessage.count({ where: { direction: "out", kind: "enquiry", status: "sent", sentAt: { gte: dayAgo(now) }, caseService: { email: svc.email } } })
      : Promise.resolve(0),
  ]);

  const decision = checkSend({
    mode: mc.mode as CaseMode,
    kind: msg.kind as OutboundKind,
    caseStatus: mc.status,
    agentPaused: mc.agentPaused,
    subscriptionActive: await hasCaseManagerAccess(mc.userId),
    hasSignedAuthority: mc.authorities.length > 0,
    serviceApproved: svc.approved,
    serviceHasEmail: Boolean(svc.email),
    approvalStatus: msg.approvalStatus,
    sendAfter: msg.sendAfter,
    now,
    servicesContactedThisMonth: contacted.size,
    serviceAlreadyContactedThisMonth: contacted.has(svc.id),
    emailsSentThisMonth: sentThisMonth.length,
    enquiriesToServiceLast24h: msg.kind === "enquiry" ? enquiriesDay : 0,
    sentToServiceLast24h: toServiceDay,
  });

  if (decision.action === "wait") return { id: msg.id, result: "wait:" + decision.reason };
  if (decision.action === "block") {
    // Temporary conditions keep the draft; permanent ones cancel it.
    const keep = ["agent_paused", "already_emailed_service_today", "monthly_email_cap", "monthly_service_cap", "subscription_inactive"].includes(decision.reason);
    if (!keep) await db.caseMessage.update({ where: { id: msg.id }, data: { status: "cancelled", error: decision.reason } });
    else await db.caseMessage.update({ where: { id: msg.id }, data: { error: decision.reason } });
    return { id: msg.id, result: "block:" + decision.reason };
  }

  // Claim the row so two ticks can't send it twice.
  const claimed = await db.caseMessage.updateMany({ where: { id: msg.id, status: { in: ["draft", "held"] } }, data: { status: "sending" } });
  if (!claimed.count) return { id: msg.id, result: "claimed_elsewhere" };

  const messageIdHeader = "<" + msg.id + "." + mc.shortId + "@" + inboxAddressFor(mc.shortId).split("@")[1] + ">";
  const res = await sendCaseMail({
    from: fromHeader(mc.user.name, mc.inboxAddress),
    to: svc.email!,
    subject: msg.subject,
    text: msg.body,
    replyTo: mc.inboxAddress,
    headers: { "Message-ID": messageIdHeader, ...(msg.inReplyTo ? { "In-Reply-To": msg.inReplyTo, References: msg.inReplyTo } : {}) },
  });
  if (!res.ok) {
    await db.caseMessage.update({ where: { id: msg.id }, data: { status: res.error === "recipient_blocked" ? "blocked" : "held", error: res.error } });
    return { id: msg.id, result: "failed:" + res.error };
  }
  await db.caseMessage.update({
    where: { id: msg.id },
    data: {
      status: "sent",
      sentAt: now,
      approvalStatus: decision.approval,
      approvedAt: decision.approval === "auto" ? msg.approvedAt : msg.approvedAt ?? now,
      messageId: messageIdHeader,
      providerEmailId: res.id ?? null,
      error: res.dryRun ? "dry_run" : null,
    },
  });
  await db.caseService.update({
    where: { id: svc.id },
    data: { lastContactAt: now, ...(msg.kind === "enquiry" && svc.status === "queued" ? { status: "sent" } : {}) },
  });

  if (mc.mode === "self_driving" && decision.approval === "auto" && !msg.sendAfter) {
    const copy = agentCopyEmail({
      serviceName: svc.name,
      subject: msg.subject,
      body: msg.body,
      pauseUrl: actionUrl(signLink({ a: "pause", c: mc.id })),
      caseUrl: caseUrl(mc.id),
    });
    await sendCaseMail({ from: "Legal Shaman Case Manager <" + mc.inboxAddress + ">", to: mc.user.email, subject: copy.subject, text: copy.text, replyTo: mc.inboxAddress });
    await db.caseMessage.create({
      data: { managedCaseId: mc.id, caseServiceId: svc.id, direction: "to_client", kind: "agent_copy", status: "sent", approvalStatus: "auto", toAddress: mc.user.email, subject: copy.subject, body: copy.text, sentAt: now },
    });
  }
  return { id: msg.id, result: res.dryRun ? "sent:dry_run" : "sent" };
}

/** Client decision on a draft in Approval mode (also usable for held Self Driving drafts). */
export async function decideDraft(
  userId: string,
  messageId: string,
  decision: "approve" | "edit" | "reject",
  editedBody?: string,
  db: Db = accountsPrisma,
): Promise<ProcessResult> {
  const msg = await db.caseMessage.findFirst({ where: { id: messageId, direction: "out", managedCase: { userId } } });
  if (!msg) return { id: messageId, result: "not_found" };
  if (!["draft", "held"].includes(msg.status)) return { id: messageId, result: "not_pending:" + msg.status };
  if (decision === "reject") {
    await db.caseMessage.update({ where: { id: msg.id }, data: { status: "cancelled", approvalStatus: "rejected", approvedAt: new Date() } });
    return { id: msg.id, result: "rejected" };
  }
  const body = decision === "edit" && editedBody?.trim() ? sanitiseMeritsLanguage(editedBody.trim()) : msg.body;
  await db.caseMessage.update({
    where: { id: msg.id },
    data: {
      approvalStatus: decision === "edit" ? "edited" : "approved",
      approvedAt: new Date(),
      body,
      originalBody: decision === "edit" ? msg.originalBody ?? msg.body : msg.originalBody,
      sendAfter: null,
    },
  });
  return processOutbound(msg.id, db);
}

/** Worker tick: send due messages, release holds, send 48h approval reminders. */
export async function runOutboundTick(db: Db = accountsPrisma, now = new Date()): Promise<ProcessResult[]> {
  const pending = await db.caseMessage.findMany({
    where: { direction: "out", status: { in: ["draft", "held"] } },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: { managedCase: { include: { user: { select: { email: true } } } }, caseService: true },
  });
  const out: ProcessResult[] = [];
  for (const m of pending) {
    if (m.managedCase.mode === "approval" && m.approvalStatus === "pending") {
      if (!m.reminderSentAt && now.getTime() - m.createdAt.getTime() >= 48 * 3600 * 1000 && m.caseService) {
        const mail = approvalRequestEmail({ serviceName: m.caseService.name, subject: m.subject, body: m.body, reviewUrl: caseUrl(m.managedCaseId) + "#msg-" + m.id, reminder: true });
        await sendCaseMail({ from: "Legal Shaman Case Manager <" + m.managedCase.inboxAddress + ">", to: m.managedCase.user.email, subject: mail.subject, text: mail.text });
        await db.caseMessage.update({ where: { id: m.id }, data: { reminderSentAt: now } });
        out.push({ id: m.id, result: "reminder" });
      }
      continue;
    }
    out.push(await processOutbound(m.id, db, now));
  }
  return out;
}

export async function relayToClient(
  caseId: string,
  serviceId: string | null,
  serviceName: string,
  analysis: { summary: string; needsReview: boolean; safeguarding: boolean },
  original: string,
  db: Db = accountsPrisma,
): Promise<void> {
  const mc = await db.managedCase.findUnique({ where: { id: caseId }, include: { user: { select: { email: true } } } });
  if (!mc) return;
  const mail = relayEmail({ serviceName, summary: analysis.summary, original, caseUrl: caseUrl(mc.id), flagged: analysis.needsReview });
  const text = analysis.safeguarding ? SAFEGUARDING_NOTE + "\n\n" + mail.text : mail.text;
  const relayMessageId = "<relay-" + caseId + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + "@" + mc.inboxAddress.split("@")[1] + ">";
  const res = await sendCaseMail({ from: "Legal Shaman Case Manager <" + mc.inboxAddress + ">", to: mc.user.email, subject: mail.subject, text, replyTo: serviceId ? serviceReplyAddress(mc.shortId, serviceId) : mc.inboxAddress, headers: { "Message-ID": relayMessageId } });
  await db.caseMessage.create({
    data: {
      managedCaseId: mc.id,
      caseServiceId: serviceId,
      direction: "to_client",
      kind: "relay",
      messageId: relayMessageId,
      status: res.ok ? "sent" : "blocked",
      approvalStatus: "auto",
      toAddress: mc.user.email,
      subject: mail.subject,
      body: text,
      error: res.ok ? (res.dryRun ? "dry_run" : null) : res.error,
      sentAt: res.ok ? new Date() : null,
    },
  });
}

export { followUpEmail } from "@/lib/case-manager/templates";

/** The client's reply to a relay, forwarded to the service. Approval mode: drafted for approval. Self Driving: forwards logistics replies, held only by caps. */
export async function draftReplyToService(caseId: string, serviceId: string, text: string, db: Db = accountsPrisma): Promise<string | null> {
  const mc = await db.managedCase.findUnique({ where: { id: caseId }, include: { services: { where: { id: serviceId } } } });
  const svc = mc?.services[0];
  if (!mc || !svc?.email || !text.trim()) return null;
  const last = await db.caseMessage.findFirst({ where: { managedCaseId: caseId, caseServiceId: serviceId, direction: "out" }, orderBy: { createdAt: "desc" } });
  const init = initialDraftState(mc.mode as CaseMode, "reply_to_service", false, new Date());
  const msg = await db.caseMessage.create({
    data: {
      managedCaseId: caseId,
      caseServiceId: serviceId,
      direction: "out",
      kind: "reply_to_service",
      status: init.status,
      approvalStatus: init.approvalStatus,
      fromAddress: mc.inboxAddress,
      toAddress: svc.email,
      subject: last?.subject?.startsWith("Re:") ? last.subject : "Re: " + (last?.subject || "Your case"),
      body: sanitiseMeritsLanguage(text.trim()) + "\n\n" + "Legal Shaman, on behalf of our client. We are not a law firm and do not give legal advice.",
      inReplyTo: last?.messageId ?? null,
    },
  });
  await notifyClientOfDraft(msg.id, db);
  return msg.id;
}
