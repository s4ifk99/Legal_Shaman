import type Stripe from "stripe";

/**
 * Stripe Tax / tax ID collection is gated until HMRC issues a UK VAT number.
 * Default off: omit automatic_tax and tax_id_collection so Checkout deploys cleanly.
 * Flip STRIPE_AUTOMATIC_TAX_ENABLED=true later with no code change.
 */
export function stripeAutomaticTaxEnabled(): boolean {
  return process.env.STRIPE_AUTOMATIC_TAX_ENABLED?.trim().toLowerCase() === "true";
}

export type CheckoutTaxOptionsInput = {
  /** When true (B2B firm checkout), also enable tax_id_collection when auto tax is on. */
  collectTaxId?: boolean;
  /** Existing Stripe customer id; required for customer_update when auto tax / tax ID is on. */
  customerId?: string | null;
};

/**
 * Fields to merge into Checkout Session create params.
 * When auto tax is off, returns an empty object (callers must not pass the gated fields).
 */
export function checkoutTaxSessionFields(
  input: CheckoutTaxOptionsInput = {},
): Pick<
  Stripe.Checkout.SessionCreateParams,
  "automatic_tax" | "tax_id_collection" | "customer_update"
> {
  if (!stripeAutomaticTaxEnabled()) return {};

  const fields: Pick<
    Stripe.Checkout.SessionCreateParams,
    "automatic_tax" | "tax_id_collection" | "customer_update"
  > = {
    automatic_tax: { enabled: true },
  };

  if (input.collectTaxId) {
    fields.tax_id_collection = { enabled: true };
  }

  if (input.customerId && input.collectTaxId) {
    // Stripe requires customer_update when tax_id_collection is on with an existing customer.
    fields.customer_update = { address: "auto", name: "auto" };
  } else if (input.customerId) {
    fields.customer_update = { address: "auto", name: "auto" };
  }

  return fields;
}
