import "server-only";

import Stripe from "stripe";
import { checkoutTaxSessionFields } from "@/lib/billing/checkout-tax";
import {
  paidWeeklyPriceId,
  privacyUpgradePriceId,
  requirePaidWeeklyPriceId,
  type MissingPriceError,
} from "@/lib/billing/prices";

export {
  billingPortalConfigurationId,
  caseManagerMonthlyPriceId,
  firmPlanPriceId,
  paidWeeklyPriceId as paidPriceId,
  privacyUpgradePriceId as privacyPriceId,
  requireCaseManagerMonthlyPriceId,
  requireFirmPlanPriceId,
  requirePaidWeeklyPriceId,
  type FirmPlanId,
  type MissingPriceError,
} from "@/lib/billing/prices";

export { checkoutTaxSessionFields, stripeAutomaticTaxEnabled } from "@/lib/billing/checkout-tax";

let cachedStripe: Stripe | null = null;
let cachedKey = "";

export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || "";
  if (!key) return null;
  if (!cachedStripe || cachedKey !== key) {
    cachedStripe = new Stripe(key);
    cachedKey = key;
  }
  return cachedStripe;
}

export function billingConfigured(): boolean {
  return Boolean(stripeClient() && paidWeeklyPriceId());
}

export function privacyCheckoutConfigured(): boolean {
  return Boolean(stripeClient() && privacyUpgradePriceId());
}

export function isMissingPriceError(error: unknown): error is MissingPriceError {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as MissingPriceError).code === "price_not_configured",
  );
}

export async function createPaidCheckout(input: {
  userId: string;
  email: string;
  origin: string;
}): Promise<Stripe.Checkout.Session> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("billing_not_configured");
  const price = requirePaidWeeklyPriceId();

  return stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    customer_email: input.email,
    client_reference_id: input.userId,
    metadata: {
      legalShamanUserId: input.userId,
      revenueCatAppUserId: input.userId,
    },
    subscription_data: {
      metadata: {
        legalShamanUserId: input.userId,
        revenueCatAppUserId: input.userId,
      },
    },
    ...checkoutTaxSessionFields({ collectTaxId: false }),
    success_url: `${input.origin}/ask-the-shaman?billing=success`,
    cancel_url: `${input.origin}/ask-the-shaman?billing=cancelled`,
    allow_promotion_codes: true,
  });
}

export async function createPrivacyCheckout(input: {
  userId: string;
  email: string;
  origin: string;
}): Promise<Stripe.Checkout.Session> {
  const stripe = stripeClient();
  const price = privacyUpgradePriceId();
  if (!stripe || !price) throw new Error("privacy_billing_not_configured");

  return stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ price, quantity: 1 }],
    customer_email: input.email,
    client_reference_id: input.userId,
    metadata: {
      legalShamanUserId: input.userId,
      product: "privacy_upgrade_99p",
    },
    ...checkoutTaxSessionFields({ collectTaxId: false }),
    success_url: `${input.origin}/ask-the-shaman?privacy=success`,
    cancel_url: `${input.origin}/ask-the-shaman?privacy=cancelled`,
  });
}
