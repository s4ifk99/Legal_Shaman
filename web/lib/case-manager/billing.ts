import "server-only";
import type Stripe from "stripe";
import { accountsPrisma } from "@/lib/db/accounts";
import { checkoutTaxSessionFields } from "@/lib/billing/checkout-tax";
import {
  billingPortalConfigurationId,
  caseManagerMonthlyPriceId,
  requireCaseManagerMonthlyPriceId,
} from "@/lib/billing/prices";
import { isMissingPriceError, stripeClient } from "@/lib/billing/stripe";
import { CASE_MANAGER_PLAN, siteUrl } from "@/lib/case-manager/config";
import { subscriptionIsActive } from "@/lib/case-manager/rules";

export function caseManagerPriceId(): string {
  return caseManagerMonthlyPriceId();
}

export function caseManagerBillingConfigured(): boolean {
  return Boolean(stripeClient() && caseManagerMonthlyPriceId());
}

export const CCR_TEXT =
  "You have 14 days to cancel and get a refund. By ticking the box you ask us to start SIA straight away, and you accept that you lose the right to cancel once the service has been fully performed.";

export async function createCaseManagerCheckout(input: {
  userId: string;
  email: string;
  origin: string;
  chatId?: string | null;
}): Promise<Stripe.Checkout.Session> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("case_manager_billing_not_configured");
  let price: string;
  try {
    price = requireCaseManagerMonthlyPriceId();
  } catch (error) {
    if (isMissingPriceError(error)) throw new Error("case_manager_billing_not_configured");
    throw error;
  }
  const existing = await accountsPrisma.caseManagerSubscription.findUnique({ where: { userId: input.userId } });
  const next = "/case-manager" + (input.chatId ? "?chatId=" + encodeURIComponent(input.chatId) : "");
  const customerId = existing?.stripeCustomerId || null;
  return stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    ...(customerId ? { customer: customerId } : { customer_email: input.email }),
    client_reference_id: input.userId,
    metadata: { legalShamanUserId: input.userId, product: CASE_MANAGER_PLAN },
    subscription_data: { metadata: { legalShamanUserId: input.userId, product: CASE_MANAGER_PLAN } },
    consent_collection: { terms_of_service: "required" },
    custom_text: {
      terms_of_service_acceptance: { message: "I agree to the [terms](" + siteUrl() + "/terms). " + CCR_TEXT },
      submit: { message: CCR_TEXT },
    },
    ...checkoutTaxSessionFields({ collectTaxId: false, customerId }),
    success_url: input.origin + next + (next.includes("?") ? "&" : "?") + "checkout=success",
    cancel_url: input.origin + "/case-manager/upgrade?checkout=cancelled",
  });
}

export async function createPortalSession(userId: string, origin: string): Promise<string | null> {
  const stripe = stripeClient();
  const sub = await accountsPrisma.caseManagerSubscription.findUnique({ where: { userId } });
  if (!stripe || !sub?.stripeCustomerId) return null;
  const configuration = billingPortalConfigurationId();
  const portal = await stripe.billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: origin + "/account",
    ...(configuration ? { configuration } : {}),
  });
  return portal.url;
}

function periodEnd(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as { current_period_end?: number } | undefined;
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const ts = item?.current_period_end ?? legacy;
  return ts ? new Date(ts * 1000) : null;
}

export function isCaseManagerSubscription(sub: Stripe.Subscription): boolean {
  if (sub.metadata?.product === CASE_MANAGER_PLAN) return true;
  const price = caseManagerPriceId();
  return Boolean(price && sub.items?.data?.some((i) => i.price?.id === price));
}

/** Mirror a Stripe subscription into the subscriptions table. Never touches users.plan. */
export async function syncCaseManagerSubscription(sub: Stripe.Subscription, fallbackUserId?: string): Promise<boolean> {
  let userId = String(sub.metadata?.legalShamanUserId || fallbackUserId || "").trim();
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id || null;
  if (!userId) {
    const bySub = await accountsPrisma.caseManagerSubscription.findFirst({
      where: { OR: [{ stripeSubscriptionId: sub.id }, ...(customerId ? [{ stripeCustomerId: customerId }] : [])] },
    });
    userId = bySub?.userId || "";
  }
  if (!userId) return false;
  const data = {
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
    status: sub.status,
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    plan: CASE_MANAGER_PLAN,
  };
  await accountsPrisma.caseManagerSubscription.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return true;
}

export async function handleCaseManagerCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  const stripe = stripeClient();
  const userId = session.client_reference_id || String(session.metadata?.legalShamanUserId || "");
  const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  if (!stripe || !subId) return;
  const sub = await stripe.subscriptions.retrieve(subId);
  await syncCaseManagerSubscription(sub, userId);
  if (userId && session.consent?.terms_of_service === "accepted") {
    await accountsPrisma.caseManagerSubscription.updateMany({
      where: { userId, immediateStartConsentAt: null },
      data: { immediateStartConsentAt: new Date() },
    });
  }
}

export type CaseManagerAccess = {
  active: boolean;
  status: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
};

/** Feature gate: does this user have an active Case Manager subscription? */
export async function getCaseManagerAccess(userId: string): Promise<CaseManagerAccess> {
  const sub = await accountsPrisma.caseManagerSubscription.findUnique({ where: { userId } });
  return {
    active: subscriptionIsActive(sub?.status, sub?.currentPeriodEnd),
    status: sub?.status ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    hasCustomer: Boolean(sub?.stripeCustomerId),
  };
}

export async function hasCaseManagerAccess(userId: string): Promise<boolean> {
  return (await getCaseManagerAccess(userId)).active;
}
