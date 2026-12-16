import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import { sendEmail } from "@/lib/email/send";
import {
  ORGANIC_PARTNER_PRICE_LABEL,
  ORGANIC_PARTNER_RENEWAL_DAYS,
  siteUrl,
} from "@/lib/organic-partners/config";
import { shouldSendRenewalReminder } from "@/lib/organic-partners/rules";

/**
 * Send ~30-day renewal reminders to active partners.
 * Reuses the Case Manager tick pattern: cron POSTs /api/organic-partners/tick.
 */
export async function runOrganicPartnerRenewalTick(now: Date = new Date()): Promise<{
  checked: number;
  sent: number;
  logged: number;
}> {
  const windowEnd = new Date(now.getTime() + ORGANIC_PARTNER_RENEWAL_DAYS * 24 * 60 * 60 * 1000);
  const candidates = await accountsPrisma.organicReferralPartner.findMany({
    where: {
      status: "active",
      renewalReminderSentAt: null,
      endsAt: { gt: now, lte: windowEnd },
    },
    take: 100,
  });

  let sent = 0;
  let logged = 0;
  for (const p of candidates) {
    if (
      !shouldSendRenewalReminder({
        status: p.status,
        endsAt: p.endsAt,
        renewalReminderSentAt: p.renewalReminderSentAt,
        now,
      })
    ) {
      continue;
    }
    const ends = p.endsAt ? p.endsAt.toLocaleDateString("en-GB") : "soon";
    const text = [
      `Hello${p.contactName ? ` ${p.contactName}` : ""},`,
      "",
      `Your Legal Shaman organic referral partner listing for ${p.firmName} ends on ${ends}.`,
      `Renewal is ${ORGANIC_PARTNER_PRICE_LABEL} for another 12 months.`,
      "",
      `Renew or ask about an invoice: ${siteUrl()}/for-firms`,
      "Or reply to this email / contact questions@legalshaman.com.",
      "",
      "Legal Shaman is not a law firm and does not provide legal advice.",
    ].join("\n");

    const result = await sendEmail({
      to: p.contactEmail,
      subject: `Legal Shaman partner listing renews soon (${p.firmName})`,
      text,
    });

    if (result.ok) {
      if (result.logged) logged += 1;
      else sent += 1;
      await accountsPrisma.organicReferralPartner.update({
        where: { id: p.id },
        data: { renewalReminderSentAt: now },
      });
    }
  }

  return { checked: candidates.length, sent, logged };
}

/** Mark partners past endsAt as expired (idempotent housekeeping). */
export async function expireOrganicPartners(now: Date = new Date()): Promise<number> {
  const result = await accountsPrisma.organicReferralPartner.updateMany({
    where: {
      status: "active",
      endsAt: { lte: now },
    },
    data: { status: "expired" },
  });
  return result.count;
}
