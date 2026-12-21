import "server-only";

import { adminEmailsFromEnv } from "@/lib/admin/admin-users";
import { accountsPrisma } from "@/lib/db/accounts";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import {
  ORGANIC_PARTNER_INVOICE_REQUEST_BLURB,
  ORGANIC_PARTNER_PRICE_LABEL,
  siteUrl,
} from "@/lib/organic-partners/config";

export type OrganicPartnerInvoiceRequestInput = {
  firmName: string;
  contactName?: string | null;
  contactEmail: string;
  website?: string | null;
  phone?: string | null;
  practiceAreas: string[];
  locationsCovered: string[];
};

export function organicPartnerInvoiceRequestNotifyTo(): string | null {
  return adminEmailsFromEnv()[0] || "questions@legalshaman.com";
}

export function buildOrganicPartnerInvoiceRequestEmail(input: {
  partnerId: string;
  firmName: string;
  contactName: string | null;
  contactEmail: string;
  website: string | null;
  phone: string | null;
  practiceAreas: string[];
  locationsCovered: string[];
}): { subject: string; text: string } {
  const adminUrl = siteUrl() + "/admin/organic-partners";
  return {
    subject: `Organic partner invoice request: ${input.firmName}`,
    text: [
      `A firm requested a Stripe invoice for the ${ORGANIC_PARTNER_PRICE_LABEL} organic referral partner listing.`,
      "",
      `Partner id: ${input.partnerId}`,
      `Firm: ${input.firmName}`,
      `Contact name: ${input.contactName || "(none)"}`,
      `Contact email: ${input.contactEmail}`,
      `Website: ${input.website || "(none)"}`,
      `Phone: ${input.phone || "(none)"}`,
      `Practice areas: ${input.practiceAreas.join(", ") || "(none)"}`,
      `Locations: ${input.locationsCovered.join(", ") || "(none)"}`,
      "",
      `Send the Stripe invoice from ${adminUrl} (do not use Checkout for this request).`,
    ].join("\n"),
  };
}

/**
 * Store a pending partner as an invoice request and notify the team.
 * Does not create or send a Stripe invoice.
 */
export async function createOrganicPartnerInvoiceRequest(
  input: OrganicPartnerInvoiceRequestInput,
): Promise<{ partnerId: string; emailed: boolean }> {
  const partner = await accountsPrisma.organicReferralPartner.create({
    data: {
      firmName: input.firmName.trim().slice(0, 512),
      contactName: input.contactName?.trim().slice(0, 255) || null,
      contactEmail: input.contactEmail.trim().toLowerCase().slice(0, 255),
      website: input.website?.trim() || null,
      phone: input.phone?.trim().slice(0, 64) || null,
      blurb: ORGANIC_PARTNER_INVOICE_REQUEST_BLURB,
      practiceAreas: input.practiceAreas,
      locationsCovered: input.locationsCovered,
      status: "pending",
    },
  });

  const to = organicPartnerInvoiceRequestNotifyTo();
  let emailed = false;
  if (to) {
    const mail = buildOrganicPartnerInvoiceRequestEmail({
      partnerId: partner.id,
      firmName: partner.firmName,
      contactName: partner.contactName,
      contactEmail: partner.contactEmail,
      website: partner.website,
      phone: partner.phone,
      practiceAreas: input.practiceAreas,
      locationsCovered: input.locationsCovered,
    });
    const sent = await sendEmail({
      to,
      replyTo: partner.contactEmail,
      subject: mail.subject,
      text: mail.text,
    }).catch(() => ({ ok: false as const, error: "send failed" }));
    emailed = Boolean(sent.ok);
    if (!sent.ok) {
      console.error("[organic-partners] invoice request email failed:", sent.error);
    } else if (!isEmailConfigured()) {
      console.log("[organic-partners] invoice request logged (email not configured)");
    }
  }

  return { partnerId: partner.id, emailed };
}
