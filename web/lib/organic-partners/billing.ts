import "server-only";
import type Stripe from "stripe";
import { accountsPrisma } from "@/lib/db/accounts";
import { stripeClient } from "@/lib/billing/stripe";
import {
  ORGANIC_PARTNER_PLAN,
  ORGANIC_PARTNER_UNIT_AMOUNT_PENCE,
  siteUrl,
} from "@/lib/organic-partners/config";
import { asStringArray, partnerTermDates } from "@/lib/organic-partners/rules";

export function organicPartnerPriceId(): string {
  return process.env.STRIPE_ORGANIC_PARTNER_PRICE_ID?.trim() || "";
}

export function organicPartnerVatTaxRateId(): string {
  return process.env.STRIPE_UK_VAT_TAX_RATE_ID?.trim() || "";
}

export function organicPartnerBillingConfigured(): boolean {
  return Boolean(stripeClient() && organicPartnerPriceId());
}

export type PartnerCheckoutInput = {
  firmName: string;
  contactName?: string | null;
  contactEmail: string;
  website?: string | null;
  phone?: string | null;
  blurb?: string | null;
  practiceAreas: string[];
  locationsCovered: string[];
  origin: string;
};

/** Create a pending partner row and a Stripe Checkout session (one-off payment + VAT invoice). */
export async function createOrganicPartnerCheckout(
  input: PartnerCheckoutInput,
): Promise<{ partnerId: string; url: string | null }> {
  const stripe = stripeClient();
  const price = organicPartnerPriceId();
  if (!stripe || !price) throw new Error("organic_partner_billing_not_configured");

  const partner = await accountsPrisma.organicReferralPartner.create({
    data: {
      firmName: input.firmName.trim().slice(0, 512),
      contactName: input.contactName?.trim().slice(0, 255) || null,
      contactEmail: input.contactEmail.trim().toLowerCase().slice(0, 255),
      website: input.website?.trim() || null,
      phone: input.phone?.trim().slice(0, 64) || null,
      blurb: input.blurb?.trim().slice(0, 2000) || null,
      practiceAreas: input.practiceAreas,
      locationsCovered: input.locationsCovered,
      status: "pending",
    },
  });

  const taxRate = organicPartnerVatTaxRateId();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price,
        quantity: 1,
        ...(taxRate ? { tax_rates: [taxRate] } : {}),
      },
    ],
    customer_email: partner.contactEmail,
    customer_creation: "always",
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { name: "auto", address: "auto" },
    invoice_creation: { enabled: true },
    client_reference_id: partner.id,
    metadata: {
      product: ORGANIC_PARTNER_PLAN,
      partnerId: partner.id,
      firmName: partner.firmName.slice(0, 200),
    },
    payment_intent_data: {
      metadata: {
        product: ORGANIC_PARTNER_PLAN,
        partnerId: partner.id,
      },
    },
    success_url:
      input.origin + "/for-firms?partner=success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: input.origin + "/for-firms?partner=cancelled",
  });

  await accountsPrisma.organicReferralPartner.update({
    where: { id: partner.id },
    data: { stripeCheckoutSessionId: session.id },
  });

  return { partnerId: partner.id, url: session.url };
}

export type AdminInvoiceInput = {
  firmName: string;
  contactName?: string | null;
  contactEmail: string;
  website?: string | null;
  phone?: string | null;
  blurb?: string | null;
  practiceAreas: string[];
  locationsCovered: string[];
  /** card (charge_automatically) or bank_transfer / send_invoice */
  collectionMethod: "charge_automatically" | "send_invoice";
  daysUntilDue?: number;
};

/** Admin: create partner + Stripe customer + invoice (card or bank transfer), then send. */
export async function createAndSendOrganicPartnerInvoice(
  input: AdminInvoiceInput,
): Promise<{ partnerId: string; invoiceId: string; invoiceUrl: string | null }> {
  const stripe = stripeClient();
  const price = organicPartnerPriceId();
  if (!stripe || !price) throw new Error("organic_partner_billing_not_configured");

  const partner = await accountsPrisma.organicReferralPartner.create({
    data: {
      firmName: input.firmName.trim().slice(0, 512),
      contactName: input.contactName?.trim().slice(0, 255) || null,
      contactEmail: input.contactEmail.trim().toLowerCase().slice(0, 255),
      website: input.website?.trim() || null,
      phone: input.phone?.trim().slice(0, 64) || null,
      blurb: input.blurb?.trim().slice(0, 2000) || null,
      practiceAreas: input.practiceAreas,
      locationsCovered: input.locationsCovered,
      status: "pending",
    },
  });

  const customer = await stripe.customers.create({
    email: partner.contactEmail,
    name: partner.firmName,
    metadata: {
      product: ORGANIC_PARTNER_PLAN,
      partnerId: partner.id,
    },
  });

  const taxRate = organicPartnerVatTaxRateId();
  const daysUntilDue =
    typeof input.daysUntilDue === "number" && input.daysUntilDue > 0
      ? Math.min(90, Math.floor(input.daysUntilDue))
      : 14;

  const invoice = await stripe.invoices.create({
    customer: customer.id,
    collection_method: input.collectionMethod,
    ...(input.collectionMethod === "send_invoice" ? { days_until_due: daysUntilDue } : {}),
    auto_advance: true,
    metadata: {
      product: ORGANIC_PARTNER_PLAN,
      partnerId: partner.id,
    },
    // Stripe sends payment reminders for send_invoice collection when configured in Dashboard.
    pending_invoice_items_behavior: "exclude",
  });

  await stripe.invoiceItems.create({
    customer: customer.id,
    invoice: invoice.id,
    pricing: { price },
    quantity: 1,
    ...(taxRate ? { tax_rates: [taxRate] } : {}),
  });

  const finalized = await stripe.invoices.finalizeInvoice(invoice.id);
  let sent = finalized;
  if (input.collectionMethod === "send_invoice") {
    sent = await stripe.invoices.sendInvoice(invoice.id);
  }

  await accountsPrisma.organicReferralPartner.update({
    where: { id: partner.id },
    data: {
      stripeCustomerId: customer.id,
      stripeInvoiceId: sent.id,
      status: "unpaid",
    },
  });

  return {
    partnerId: partner.id,
    invoiceId: sent.id,
    invoiceUrl: sent.hosted_invoice_url ?? sent.invoice_pdf ?? null,
  };
}

export function isOrganicPartnerCheckout(session: Stripe.Checkout.Session): boolean {
  return session.metadata?.product === ORGANIC_PARTNER_PLAN;
}

export function isOrganicPartnerInvoice(invoice: Stripe.Invoice): boolean {
  if (invoice.metadata?.product === ORGANIC_PARTNER_PLAN) return true;
  const price = organicPartnerPriceId();
  if (!price) return false;
  const lines = invoice.lines?.data || [];
  return lines.some((line) => {
    const linePrice =
      "pricing" in line && line.pricing && typeof line.pricing === "object"
        ? (line.pricing as { price_details?: { price?: string } }).price_details?.price
        : undefined;
    const legacy = (line as { price?: { id?: string } }).price?.id;
    return linePrice === price || legacy === price;
  });
}

/** Activate a partner for 12 months from now. Idempotent if already active with Stripe ids. */
export async function activateOrganicPartner(input: {
  partnerId?: string | null;
  stripeCustomerId?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeInvoiceId?: string | null;
  activatedAt?: Date;
}): Promise<boolean> {
  const activatedAt = input.activatedAt ?? new Date();
  const { startsAt, endsAt } = partnerTermDates(activatedAt);

  let partner =
    (input.partnerId
      ? await accountsPrisma.organicReferralPartner.findUnique({ where: { id: input.partnerId } })
      : null) ||
    (input.stripeInvoiceId
      ? await accountsPrisma.organicReferralPartner.findFirst({
          where: { stripeInvoiceId: input.stripeInvoiceId },
        })
      : null) ||
    (input.stripeCheckoutSessionId
      ? await accountsPrisma.organicReferralPartner.findFirst({
          where: { stripeCheckoutSessionId: input.stripeCheckoutSessionId },
        })
      : null);

  if (!partner) return false;

  // Already active for this payment: keep existing term, refresh Stripe ids only.
  if (partner.status === "active" && partner.endsAt && partner.endsAt > activatedAt) {
    await accountsPrisma.organicReferralPartner.update({
      where: { id: partner.id },
      data: {
        stripeCustomerId: input.stripeCustomerId || partner.stripeCustomerId,
        stripeCheckoutSessionId: input.stripeCheckoutSessionId || partner.stripeCheckoutSessionId,
        stripePaymentIntentId: input.stripePaymentIntentId || partner.stripePaymentIntentId,
        stripeInvoiceId: input.stripeInvoiceId || partner.stripeInvoiceId,
      },
    });
    return true;
  }

  await accountsPrisma.organicReferralPartner.update({
    where: { id: partner.id },
    data: {
      status: "active",
      startsAt,
      endsAt,
      stripeCustomerId: input.stripeCustomerId || partner.stripeCustomerId,
      stripeCheckoutSessionId: input.stripeCheckoutSessionId || partner.stripeCheckoutSessionId,
      stripePaymentIntentId: input.stripePaymentIntentId || partner.stripePaymentIntentId,
      stripeInvoiceId: input.stripeInvoiceId || partner.stripeInvoiceId,
    },
  });
  return true;
}

export async function handleOrganicPartnerCheckoutCompleted(
  session: Stripe.Checkout.Session,
): Promise<void> {
  if (!isOrganicPartnerCheckout(session)) return;
  const partnerId = session.client_reference_id || String(session.metadata?.partnerId || "");
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;
  const invoiceId =
    typeof session.invoice === "string" ? session.invoice : session.invoice?.id || null;

  await activateOrganicPartner({
    partnerId: partnerId || null,
    stripeCustomerId: customerId || null,
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: paymentIntentId || null,
    stripeInvoiceId: invoiceId,
  });
}

export async function handleOrganicPartnerInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  if (!isOrganicPartnerInvoice(invoice)) return;
  const partnerId = String(invoice.metadata?.partnerId || "");
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  await activateOrganicPartner({
    partnerId: partnerId || null,
    stripeCustomerId: customerId || null,
    stripeInvoiceId: invoice.id,
  });
}

export async function recordOrganicPartnerClick(partnerId: string): Promise<string | null> {
  const partner = await accountsPrisma.organicReferralPartner.findUnique({
    where: { id: partnerId },
  });
  if (!partner || !partnerIsLive(partner.status, partner.endsAt)) return null;
  await accountsPrisma.organicReferralPartner.update({
    where: { id: partnerId },
    data: { referralClickCount: { increment: 1 } },
  });
  const website = partner.website?.trim();
  if (website && /^https?:\/\//i.test(website)) return website;
  return siteUrl() + "/for-firms";
}

function partnerIsLive(status: string, endsAt: Date | null): boolean {
  if (status !== "active") return false;
  if (endsAt && endsAt.getTime() <= Date.now()) return false;
  return true;
}

/** Expose unit amount for scripts/docs; unused by Checkout (price id is source of truth). */
export function organicPartnerUnitAmountPence(): number {
  return ORGANIC_PARTNER_UNIT_AMOUNT_PENCE;
}

export function partnerPracticeAreas(partner: { practiceAreas: unknown }): string[] {
  return asStringArray(partner.practiceAreas);
}

export function partnerLocations(partner: { locationsCovered: unknown }): string[] {
  return asStringArray(partner.locationsCovered);
}
