/** Pure Case Manager decision rules (modes, guardrails, caps). No DB or network. */
import { CAPS, FIRST_CONTACT_HOLD_MS, type CaseMode } from "@/lib/case-manager/config";

export type OutboundKind = "enquiry" | "follow_up" | "reply_to_service";

export type SendCheckInput = {
  mode: CaseMode;
  kind: OutboundKind;
  caseStatus: string;
  agentPaused: boolean;
  subscriptionActive: boolean;
  hasSignedAuthority: boolean;
  serviceApproved: boolean;
  serviceHasEmail: boolean;
  approvalStatus: string;
  sendAfter: Date | null;
  now: Date;
  /** Distinct services already contacted this calendar month (this service excluded). */
  servicesContactedThisMonth: number;
  serviceAlreadyContactedThisMonth: boolean;
  emailsSentThisMonth: number;
  /** Enquiries sent by Legal Shaman to this service email in the last 24h, all clients. */
  enquiriesToServiceLast24h: number;
  /** Outbound already sent to this service from this case in the last 24h. */
  sentToServiceLast24h: number;
};

export type SendDecision =
  | { action: "send"; approval: "auto" | "approved" | "edited" }
  | { action: "wait"; reason: "awaiting_client_approval" | "first_contact_hold" }
  | { action: "block"; reason: string };

export function checkSend(i: SendCheckInput): SendDecision {
  if (!i.subscriptionActive) return { action: "block", reason: "subscription_inactive" };
  if (i.caseStatus === "closed") return { action: "block", reason: "case_closed" };
  if (!i.hasSignedAuthority) return { action: "block", reason: "authority_not_signed" };
  if (!i.serviceApproved) return { action: "block", reason: "service_not_approved" };
  if (!i.serviceHasEmail) return { action: "block", reason: "service_has_no_email" };
  if (i.approvalStatus === "rejected") return { action: "block", reason: "rejected_by_client" };

  if (i.mode === "approval") {
    if (i.approvalStatus !== "approved" && i.approvalStatus !== "edited") {
      return { action: "wait", reason: "awaiting_client_approval" };
    }
  } else {
    // Self Driving: a paused agent sends nothing new; client-approved drafts still go.
    const clientApproved = i.approvalStatus === "approved" || i.approvalStatus === "edited";
    if (i.agentPaused && !clientApproved) return { action: "block", reason: "agent_paused" };
  }

  if (i.emailsSentThisMonth >= CAPS.emailsPerCasePerMonth) return { action: "block", reason: "monthly_email_cap" };
  if (
    i.kind === "enquiry" &&
    !i.serviceAlreadyContactedThisMonth &&
    i.servicesContactedThisMonth >= CAPS.servicesPerCasePerMonth
  ) {
    return { action: "block", reason: "monthly_service_cap" };
  }
  if (i.kind === "enquiry" && i.enquiriesToServiceLast24h >= CAPS.enquiriesPerServicePerDay) {
    return { action: "wait", reason: "first_contact_hold" } as SendDecision; // retried next tick
  }
  if (i.sentToServiceLast24h >= 1 && i.kind !== "reply_to_service") {
    return { action: "block", reason: "already_emailed_service_today" };
  }

  if (i.mode === "self_driving" && i.sendAfter && i.sendAfter.getTime() > i.now.getTime()) {
    return { action: "wait", reason: "first_contact_hold" };
  }

  const approval =
    i.approvalStatus === "approved" || i.approvalStatus === "edited" ? i.approvalStatus : "auto";
  return { action: "send", approval };
}

/** Initial state for a new outbound draft, by mode. */
export function initialDraftState(
  mode: CaseMode,
  kind: OutboundKind,
  isFirstContact: boolean,
  now: Date,
): { status: "draft" | "held"; approvalStatus: "pending" | "auto"; sendAfter: Date | null } {
  if (mode === "approval") return { status: "draft", approvalStatus: "pending", sendAfter: null };
  if (kind === "enquiry" && isFirstContact) {
    return { status: "held", approvalStatus: "auto", sendAfter: new Date(now.getTime() + FIRST_CONTACT_HOLD_MS) };
  }
  return { status: "held", approvalStatus: "auto", sendAfter: null };
}

/** Can the client switch mode? Self Driving always needs the extra tick box. */
export function canChooseMode(mode: CaseMode, selfDrivingAck: boolean): { ok: boolean; error?: string } {
  if (mode === "self_driving" && !selfDrivingAck) return { ok: false, error: "self_driving_ack_required" };
  return { ok: true };
}

export function subscriptionIsActive(status: string | null | undefined, periodEnd: Date | null | undefined, now = new Date()): boolean {
  if (!status) return false;
  if (status !== "active" && status !== "trialing") return false;
  if (periodEnd && periodEnd.getTime() < now.getTime() - 3 * 24 * 3600 * 1000) return false; // grace for webhook lag
  return true;
}

/** Phrases the agent must never send on the client's behalf (accepting, paying, instructing). */
const COMMITMENT_PATTERNS: RegExp[] = [
  /\b(we|i) (accept|confirm) (the|this|that) (appointment|slot|quote|fee|offer)/i,
  /\bplease (go ahead|proceed) (and|with) (book|the booking)/i,
  /\b(the client|we) (agree|agrees) to (pay|the fee)/i,
  /\bwe (hereby )?instruct you\b/i,
  /\b(card|payment) details\b/i,
];

export function containsCommitment(text: string): boolean {
  return COMMITMENT_PATTERNS.some((re) => re.test(text));
}

/** Working days (Mon–Fri) elapsed between two dates, ignoring UK bank holidays. */
export function workingDaysBetween(from: Date, to: Date): number {
  if (to <= from) return 0;
  let count = 0;
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  while (d.getTime() < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}
