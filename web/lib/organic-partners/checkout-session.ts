import type Stripe from "stripe";
import { checkoutTaxSessionFields, stripeAutomaticTaxEnabled } from "@/lib/billing/checkout-tax";
import { FIRM_PLAN_META, type FirmPlanId } from "@/lib/billing/prices";
import { ORGANIC_PARTNER_PLAN } from "@/lib/organic-partners/config";

export type OrganicPartnerCheckoutSessionParamsInput = {
  partnerId: string;
  firmName: string;
  customerId: string;
  priceId: string;
  plan: FirmPlanId;
  /** Manual exclusive UK VAT tax rate when automatic tax is off. */
  taxRateId?: string;
  origin: string;
};

/**
 * Build Stripe Hosted Checkout session params for B2B firm plans.
 * Always subscription mode. automatic_tax / tax_id_collection only when
 * STRIPE_AUTOMATIC_TAX_ENABLED=true.
 */
export function buildOrganicPartnerCheckoutSessionParams(
  input: OrganicPartnerCheckoutSessionParamsInput,
): Stripe.Checkout.SessionCreateParams {
  const autoTax = stripeAutomaticTaxEnabled();
  const taxRate = !autoTax ? input.taxRateId?.trim() || "" : "";
  const partnerMeta = {
    product: ORGANIC_PARTNER_PLAN,
    partnerId: input.partnerId,
    firmName: input.firmName.slice(0, 200),
    firmPlan: input.plan,
  };

  return {
    mode: "subscription",
    customer: input.customerId,
    line_items: [
      {
        price: input.priceId,
        quantity: 1,
        ...(taxRate ? { tax_rates: [taxRate] } : {}),
      },
    ],
    billing_address_collection: "required",
    ...checkoutTaxSessionFields({
      collectTaxId: true,
      customerId: input.customerId,
    }),
    client_reference_id: input.partnerId,
    metadata: partnerMeta,
    subscription_data: {
      metadata: partnerMeta,
      description: `Legal Shaman ${FIRM_PLAN_META[input.plan].label}: ${input.firmName.slice(0, 100)}`,
    },
    success_url:
      input.origin + "/for-firms?partner=success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: input.origin + "/for-firms?partner=cancelled",
  };
}

/** True when a Checkout session should activate a partner listing. */
export function checkoutSessionReadyToActivate(
  session: Pick<Stripe.Checkout.Session, "payment_status" | "status" | "mode">,
): boolean {
  if (session.status === "expired") return false;
  // subscription or payment: paid / no_payment_required unlocks the listing.
  return session.payment_status === "paid" || session.payment_status === "no_payment_required";
}
