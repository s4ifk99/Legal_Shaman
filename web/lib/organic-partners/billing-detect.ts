/**
 * Pure Stripe object detectors for organic partner billing.
 * Kept free of server-only / DB so unit tests can import them.
 */
import type Stripe from "stripe";
import { ORGANIC_PARTNER_PLAN } from "@/lib/organic-partners/config";

export function isOrganicPartnerCheckout(session: {
  metadata?: Stripe.Metadata | null;
}): boolean {
  return session.metadata?.product === ORGANIC_PARTNER_PLAN;
}

export function isOrganicPartnerInvoiceFromMeta(invoice: {
  metadata?: Stripe.Metadata | null;
}): boolean {
  return invoice.metadata?.product === ORGANIC_PARTNER_PLAN;
}

/** Next partner status after an invoice payment issue (never demotes an active listing). */
export function partnerStatusAfterInvoiceIssue(
  currentStatus: string,
  outcome: "failed" | "voided" | "uncollectible",
): string | null {
  if (currentStatus === "active") return null;
  if (outcome === "failed") return "unpaid";
  return "cancelled";
}

/** Next partner status after Checkout expires (only pending/unpaid). */
export function partnerStatusAfterCheckoutExpired(currentStatus: string): string | null {
  if (currentStatus === "pending" || currentStatus === "unpaid") return "cancelled";
  return null;
}
