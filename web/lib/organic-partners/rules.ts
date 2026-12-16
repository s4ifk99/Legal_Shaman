import {
  ORGANIC_PARTNER_RENEWAL_DAYS,
  ORGANIC_PARTNER_TERM_MONTHS,
  type OrganicPartnerStatus,
} from "@/lib/organic-partners/config";

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  // Clamp when landing on a shorter month (e.g. 31 Jan + 1 month).
  if (d.getUTCDate() < day) d.setUTCDate(0);
  return d;
}

export function partnerTermDates(activatedAt: Date): { startsAt: Date; endsAt: Date } {
  return {
    startsAt: activatedAt,
    endsAt: addMonths(activatedAt, ORGANIC_PARTNER_TERM_MONTHS),
  };
}

export function partnerIsActive(
  status: string | null | undefined,
  endsAt: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status !== "active") return false;
  if (endsAt && endsAt.getTime() <= now.getTime()) return false;
  return true;
}

export function partnerEffectiveStatus(
  status: string,
  endsAt: Date | null | undefined,
  now: Date = new Date(),
): OrganicPartnerStatus {
  if (status === "active" && endsAt && endsAt.getTime() <= now.getTime()) return "expired";
  if (
    status === "pending" ||
    status === "active" ||
    status === "expired" ||
    status === "cancelled" ||
    status === "unpaid"
  ) {
    return status;
  }
  return "pending";
}

/** True when renewal reminder should fire (about 30 days before endsAt, not yet sent). */
export function shouldSendRenewalReminder(input: {
  status: string;
  endsAt: Date | null | undefined;
  renewalReminderSentAt: Date | null | undefined;
  now?: Date;
}): boolean {
  if (input.status !== "active" || !input.endsAt) return false;
  if (input.renewalReminderSentAt) return false;
  const now = input.now ?? new Date();
  if (input.endsAt.getTime() <= now.getTime()) return false;
  const msUntilEnd = input.endsAt.getTime() - now.getTime();
  const windowMs = ORGANIC_PARTNER_RENEWAL_DAYS * 24 * 60 * 60 * 1000;
  return msUntilEnd <= windowMs;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string")
    .map((s) => s.trim())
    .filter(Boolean);
}
