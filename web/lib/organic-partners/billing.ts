import "server-only";
import type Stripe from "stripe";
import { accountsPrisma } from "@/lib/db/accounts";
import {
  DEFAULT_FIRM_PLAN,
  firmPlanPriceId,
  isFirmPlanId,
  requireFirmPlanPriceId,
  type FirmPlanId,
} from "@/lib/billing/prices";
import { stripeAutomaticTaxEnabled } from "@/lib/billing/checkout-tax";
import { isMissingPriceError, stripeClient } from "@/lib/billing/stripe";
import {
  ORGANIC_PARTNER_PLAN,
  ORGANIC_PARTNER_UNIT_AMOUNT_PENCE,
  siteUrl,
} from "@/lib/organic-partners/config";
import {
  isOrganicPartnerCheckout,
  partnerStatusAfterCheckoutExpired,
  partnerStatusAfterInvoiceIssue,
} from "@/lib/organic-partners/billing-detect";
import {
  buildOrganicPartnerCheckoutSessionParams,
  checkoutSessionReadyToActivate,
} from "@/lib/organic-partners/checkout-session";
import { invoiceSubscriptionId } from "@/lib/billing/webhook-utils";
import { asStringArray, partnerTermDates } from "@/lib/organic-partners/rules";

export {
  isOrganicPartnerCheckout,
  partnerStatusAfterCheckoutExpired,
  partnerStatusAfterInvoiceIssue,
} from "@/lib/organic-partners/billing-detect";
export {
  buildOrganicPartnerCheckoutSessionParams,
  checkoutSessionReadyToActivate,
} from "@/lib/organic-partners/checkout-session";

/** @deprecated Prefer firmPlanPriceId("founding"). */
export function organicPartnerPriceId(): string {
  return firmPlanPriceId("founding");
}

export function organicPartnerVatTaxRateId(): string {
  return process.env.STRIPE_UK_VAT_TAX_RATE_ID?.trim() || "";
}

/** True when at least the default Organic Leads (£299/yr) price is configured. */
export function organicPartnerBillingConfigured(): boolean {
  return Boolean(stripeClient() && firmPlanPriceId(DEFAULT_FIRM_PLAN));
}

export function resolveFirmCheckoutPlan(value: unknown): FirmPlanId {
  return isFirmPlanId(value) ? value : DEFAULT_FIRM_PLAN;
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
  /** founding (default) | standard | growth */
  plan?: FirmPlanId | string | null;
};

/** Create a pending partner row and a Stripe Hosted Checkout session (subscription mode). */
export async function createOrganicPartnerCheckout(
  input: PartnerCheckoutInput,
): Promise<{ partnerId: string; url: string | null; plan: FirmPlanId }> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("organic_partner_billing_not_configured");
  const plan = resolveFirmCheckoutPlan(input.plan);
  let price: string;
  try {
    price = requireFirmPlanPriceId(plan);
  } catch (error) {
    if (isMissingPriceError(error)) {
      const err = new Error("organic_partner_billing_not_configured");
      (err as Error & { detail?: unknown }).detail = error;
      throw err;
    }
    throw error;
  }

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

  try {
    // Create the customer first: Stripe requires `customer` whenever customer_update is set
    // (needed for tax_id_collection / VAT number capture when auto tax is on).
    const customer = await stripe.customers.create({
      email: partner.contactEmail,
      name: partner.firmName,
      metadata: {
        product: ORGANIC_PARTNER_PLAN,
        partnerId: partner.id,
        firmPlan: plan,
      },
    });

    const session = await stripe.checkout.sessions.create(
      buildOrganicPartnerCheckoutSessionParams({
        partnerId: partner.id,
        firmName: partner.firmName,
        customerId: customer.id,
        priceId: price,
        plan,
        // Manual VAT line only while Stripe Tax is off (pre–HMRC VAT number).
        taxRateId: stripeAutomaticTaxEnabled() ? undefined : organicPartnerVatTaxRateId() || undefined,
        origin: input.origin,
      }),
    );

    await accountsPrisma.organicReferralPartner.update({
      where: { id: partner.id },
      data: {
        stripeCheckoutSessionId: session.id,
        stripeCustomerId: customer.id,
      },
    });

    return { partnerId: partner.id, url: session.url, plan };
  } catch (error) {
    // Avoid leaving orphan pending rows when Stripe customer/session creation fails.
    await accountsPrisma.organicReferralPartner
      .update({
        where: { id: partner.id },
        data: { status: "cancelled" },
      })
      .catch(() => null);
    throw error;
  }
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
  if (!stripe) throw new Error("organic_partner_billing_not_configured");
  let price: string;
  try {
    price = requireFirmPlanPriceId("founding");
  } catch {
    throw new Error("organic_partner_billing_not_configured");
  }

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

  try {
    const customer = await stripe.customers.create({
      email: partner.contactEmail,
      name: partner.firmName,
      metadata: {
        product: ORGANIC_PARTNER_PLAN,
        partnerId: partner.id,
        firmPlan: "founding",
      },
    });

    const taxRate = stripeAutomaticTaxEnabled() ? "" : organicPartnerVatTaxRateId();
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
  } catch (error) {
    await accountsPrisma.organicReferralPartner
      .update({
        where: { id: partner.id },
        data: { status: "cancelled" },
      })
      .catch(() => null);
    throw error;
  }
}

export function isOrganicPartnerInvoice(invoice: Stripe.Invoice): boolean {
  if (invoice.metadata?.product === ORGANIC_PARTNER_PLAN) return true;
  const firmPrices = new Set(
    (["founding", "standard", "growth"] as const)
      .map((plan) => firmPlanPriceId(plan))
      .filter(Boolean),
  );
  if (firmPrices.size === 0) return false;
  const lines = invoice.lines?.data || [];
  return lines.some((line) => {
    const linePrice =
      "pricing" in line && line.pricing && typeof line.pricing === "object"
        ? (line.pricing as { price_details?: { price?: string } }).price_details?.price
        : undefined;
    const legacy = (line as { price?: { id?: string } }).price?.id;
    return (linePrice && firmPrices.has(linePrice)) || (legacy && firmPrices.has(legacy));
  });
}

/** Activate a partner for 12 months from now. Idempotent if already active with Stripe ids. */
export async function activateOrganicPartner(input: {
  partnerId?: string | null;
  stripeCustomerId?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeInvoiceId?: string | null;
  stripeSubscriptionId?: string | null;
  /** When set (from Stripe subscription period), overrides the default 12-month term. */
  endsAt?: Date | null;
  activatedAt?: Date;
}): Promise<boolean> {
  const activatedAt = input.activatedAt ?? new Date();
  const term = partnerTermDates(activatedAt);
  const startsAt = term.startsAt;
  const endsAt = input.endsAt ?? term.endsAt;

  let partner =
    (input.partnerId
      ? await accountsPrisma.organicReferralPartner.findUnique({ where: { id: input.partnerId } })
      : null) ||
    (input.stripeSubscriptionId
      ? await accountsPrisma.organicReferralPartner.findFirst({
          where: { stripeSubscriptionId: input.stripeSubscriptionId },
        })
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
      : null) ||
    // Checkout-created invoices may arrive before session ids are linked; match pending/unpaid by customer.
    (input.stripeCustomerId
      ? await accountsPrisma.organicReferralPartner.findFirst({
          where: {
            stripeCustomerId: input.stripeCustomerId,
            status: { in: ["pending", "unpaid"] },
          },
          orderBy: { createdAt: "desc" },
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
        stripeSubscriptionId: input.stripeSubscriptionId || partner.stripeSubscriptionId,
        ...(input.endsAt ? { endsAt: input.endsAt } : {}),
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
      stripeSubscriptionId: input.stripeSubscriptionId || partner.stripeSubscriptionId,
    },
  });
  return true;
}

function subscriptionPeriodEnd(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as { current_period_end?: number } | undefined;
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const ts = item?.current_period_end ?? legacy;
  return ts ? new Date(ts * 1000) : null;
}

export function isOrganicPartnerSubscription(sub: Stripe.Subscription): boolean {
  if (sub.metadata?.product === ORGANIC_PARTNER_PLAN) return true;
  const firmPrices = new Set(
    (["founding", "standard", "growth"] as const)
      .map((plan) => firmPlanPriceId(plan))
      .filter(Boolean),
  );
  return Boolean(firmPrices.size && sub.items?.data?.some((i) => i.price?.id && firmPrices.has(i.price.id)));
}

/** Mirror a firm subscription into the partner row (activate / refresh term). */
export async function syncOrganicPartnerSubscription(
  sub: Stripe.Subscription,
  fallbackPartnerId?: string,
): Promise<boolean> {
  const partnerId =
    String(sub.metadata?.partnerId || fallbackPartnerId || "").trim() || null;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id || null;
  const active = sub.status === "active" || sub.status === "trialing";
  if (!active) {
    if (!partnerId && !sub.id) return false;
    const partner =
      (partnerId
        ? await accountsPrisma.organicReferralPartner.findUnique({ where: { id: partnerId } })
        : null) ||
      (await accountsPrisma.organicReferralPartner.findFirst({
        where: { stripeSubscriptionId: sub.id },
      }));
    if (!partner || partner.status !== "active") return false;
    await accountsPrisma.organicReferralPartner.update({
      where: { id: partner.id },
      data: {
        status: sub.status === "canceled" || sub.status === "unpaid" ? "unpaid" : partner.status,
        stripeSubscriptionId: sub.id,
        stripeCustomerId: customerId || partner.stripeCustomerId,
      },
    });
    return true;
  }
  return activateOrganicPartner({
    partnerId,
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
    endsAt: subscriptionPeriodEnd(sub),
  });
}

export async function handleOrganicPartnerCheckoutCompleted(
  session: Stripe.Checkout.Session,
): Promise<void> {
  if (!isOrganicPartnerCheckout(session)) return;
  if (!checkoutSessionReadyToActivate(session)) return;
  const partnerId = session.client_reference_id || String(session.metadata?.partnerId || "");
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;
  const invoiceId =
    typeof session.invoice === "string" ? session.invoice : session.invoice?.id || null;
  const subscriptionId =
    typeof session.subscription === "string" ? session.subscription : session.subscription?.id || null;

  const stripe = stripeClient();
  if (stripe && subscriptionId) {
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    await syncOrganicPartnerSubscription(sub, partnerId || undefined);
    return;
  }

  await activateOrganicPartner({
    partnerId: partnerId || null,
    stripeCustomerId: customerId || null,
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: paymentIntentId || null,
    stripeInvoiceId: invoiceId,
    stripeSubscriptionId: subscriptionId,
  });
}

/** Abandoned / timed-out Checkout: mark pending partner cancelled so admin does not treat it as live. */
export async function handleOrganicPartnerCheckoutExpired(
  session: Stripe.Checkout.Session,
): Promise<void> {
  if (!isOrganicPartnerCheckout(session)) return;
  const partnerId = session.client_reference_id || String(session.metadata?.partnerId || "");
  const partner =
    (partnerId
      ? await accountsPrisma.organicReferralPartner.findUnique({ where: { id: partnerId } })
      : null) ||
    (await accountsPrisma.organicReferralPartner.findFirst({
      where: { stripeCheckoutSessionId: session.id },
    }));
  if (!partner) return;
  const next = partnerStatusAfterCheckoutExpired(partner.status);
  if (!next) return;
  await accountsPrisma.organicReferralPartner.update({
    where: { id: partner.id },
    data: { status: next },
  });
}

export async function handleOrganicPartnerInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  if (!isOrganicPartnerInvoice(invoice)) return;
  const partnerId = String(invoice.metadata?.partnerId || "");
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  const stripe = stripeClient();
  const subRef = invoiceSubscriptionId(invoice);
  if (stripe && subRef) {
    const sub = await stripe.subscriptions.retrieve(subRef);
    await syncOrganicPartnerSubscription(sub, partnerId || undefined);
    return;
  }
  await activateOrganicPartner({
    partnerId: partnerId || null,
    stripeCustomerId: customerId || null,
    stripeInvoiceId: invoice.id,
  });
}

/**
 * Failed, voided, or uncollectible admin/Checkout invoices.
 * Keeps active partners alone (payment already succeeded elsewhere); marks pending/unpaid as unpaid or cancelled.
 */
export async function handleOrganicPartnerInvoicePaymentIssue(
  invoice: Stripe.Invoice,
  outcome: "failed" | "voided" | "uncollectible",
): Promise<void> {
  if (!isOrganicPartnerInvoice(invoice)) return;
  const partnerId = String(invoice.metadata?.partnerId || "");
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  const partner =
    (partnerId
      ? await accountsPrisma.organicReferralPartner.findUnique({ where: { id: partnerId } })
      : null) ||
    (await accountsPrisma.organicReferralPartner.findFirst({
      where: { stripeInvoiceId: invoice.id },
    })) ||
    (customerId
      ? await accountsPrisma.organicReferralPartner.findFirst({
          where: {
            stripeCustomerId: customerId,
            status: { in: ["pending", "unpaid"] },
          },
          orderBy: { createdAt: "desc" },
        })
      : null);
  if (!partner) return;
  const nextStatus = partnerStatusAfterInvoiceIssue(partner.status, outcome);
  if (!nextStatus) return;
  await accountsPrisma.organicReferralPartner.update({
    where: { id: partner.id },
    data: {
      status: nextStatus,
      stripeInvoiceId: invoice.id,
      stripeCustomerId: customerId || partner.stripeCustomerId,
    },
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
