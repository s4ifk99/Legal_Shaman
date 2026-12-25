import "server-only";

import { accountsPrisma } from "@/lib/db/accounts";
import { ensureBillingSchema } from "@/lib/billing/schema";
import { billingPortalConfigurationId } from "@/lib/billing/prices";
import { stripeClient } from "@/lib/billing/stripe";

export type PortalCustomerLookup = {
  customerId: string;
  source: "billing_subscription" | "case_manager";
};

/** Find a Stripe customer id for the signed-in user (B2C paid plan or Case Manager). */
export async function findStripeCustomerForUser(userId: string): Promise<PortalCustomerLookup | null> {
  await ensureBillingSchema();
  const [billing, caseManager] = await Promise.all([
    accountsPrisma.billingSubscription.findUnique({ where: { userId } }),
    accountsPrisma.caseManagerSubscription.findUnique({ where: { userId } }),
  ]);

  const billingCustomer = billing?.providerCustomerId?.trim() || "";
  if (billing?.provider === "stripe" && billingCustomer) {
    return { customerId: billingCustomer, source: "billing_subscription" };
  }

  const cmCustomer = caseManager?.stripeCustomerId?.trim() || "";
  if (cmCustomer) {
    return { customerId: cmCustomer, source: "case_manager" };
  }

  return null;
}

export async function createBillingPortalSession(input: {
  userId: string;
  origin: string;
  returnPath?: string;
}): Promise<{ url: string; source: PortalCustomerLookup["source"] }> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("billing_not_configured");

  const customer = await findStripeCustomerForUser(input.userId);
  if (!customer) {
    const err = new Error("no_stripe_customer");
    (err as Error & { code?: string }).code = "no_stripe_customer";
    throw err;
  }

  const returnPath = input.returnPath?.startsWith("/") ? input.returnPath : "/account";
  const configuration = billingPortalConfigurationId();

  const portal = await stripe.billingPortal.sessions.create({
    customer: customer.customerId,
    return_url: `${input.origin}${returnPath}`,
    ...(configuration ? { configuration } : {}),
  });

  if (!portal.url) throw new Error("portal_url_missing");
  return { url: portal.url, source: customer.source };
}
