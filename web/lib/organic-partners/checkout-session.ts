import type Stripe from "stripe";
import { ORGANIC_PARTNER_PLAN } from "@/lib/organic-partners/config";

export type OrganicPartnerCheckoutSessionParamsInput = {
  partnerId: string;
  firmName: string;
  customerId: string;
  priceId: string;
  taxRateId?: string;
  origin: string;
};

/**
 * Build Stripe Checkout session params for organic partners.
 * tax_id_collection + customer_update require an existing `customer` id;
 * Stripe rejects customer_update when only customer_email / customer_creation are set.
 */
export function buildOrganicPartnerCheckoutSessionParams(
  input: OrganicPartnerCheckoutSessionParamsInput,
): Stripe.Checkout.SessionCreateParams {
  const taxRate = input.taxRateId?.trim() || "";
  return {
    mode: "payment",
    customer: input.customerId,
    line_items: [
      {
        price: input.priceId,
        quantity: 1,
        ...(taxRate ? { tax_rates: [taxRate] } : {}),
      },
    ],
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { name: "auto", address: "auto" },
    invoice_creation: { enabled: true },
    client_reference_id: input.partnerId,
    metadata: {
      product: ORGANIC_PARTNER_PLAN,
      partnerId: input.partnerId,
      firmName: input.firmName.slice(0, 200),
    },
    payment_intent_data: {
      metadata: {
        product: ORGANIC_PARTNER_PLAN,
        partnerId: input.partnerId,
      },
    },
    success_url:
      input.origin + "/for-firms?partner=success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: input.origin + "/for-firms?partner=cancelled",
  };
}
