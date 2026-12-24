import { NextResponse } from "next/server";
import type Stripe from "stripe";

import { stripeClient } from "@/lib/billing/stripe";
import { syncStripeSubscription } from "@/lib/billing/subscriptions";
import {
  claimStripeWebhookEvent,
  invoiceSubscriptionId,
  releaseStripeWebhookEvent,
} from "@/lib/billing/webhook-idempotency";
import {
  handleCaseManagerCheckoutCompleted,
  isCaseManagerSubscription,
  syncCaseManagerSubscription,
} from "@/lib/case-manager/billing";
import { CASE_MANAGER_PLAN } from "@/lib/case-manager/config";
import {
  handleOrganicPartnerCheckoutCompleted,
  handleOrganicPartnerCheckoutExpired,
  handleOrganicPartnerInvoicePaid,
  handleOrganicPartnerInvoicePaymentIssue,
  isOrganicPartnerCheckout,
  isOrganicPartnerInvoice,
  isOrganicPartnerSubscription,
  syncOrganicPartnerSubscription,
} from "@/lib/organic-partners/billing";
import { ORGANIC_PARTNER_PLAN } from "@/lib/organic-partners/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function syncSubscriptionById(
  stripe: Stripe,
  subscriptionId: string,
  fallbackUserId?: string,
): Promise<void> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (isOrganicPartnerSubscription(subscription)) {
    await syncOrganicPartnerSubscription(subscription, fallbackUserId);
    return;
  }
  if (isCaseManagerSubscription(subscription)) {
    await syncCaseManagerSubscription(subscription, fallbackUserId);
    return;
  }
  await syncStripeSubscription(subscription, fallbackUserId);
}

async function handleInvoicePaid(stripe: Stripe, invoice: Stripe.Invoice): Promise<void> {
  if (isOrganicPartnerInvoice(invoice)) {
    await handleOrganicPartnerInvoicePaid(invoice);
  }
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return;
  // Always re-fetch: webhook invoice payloads can be stale or partial.
  await syncSubscriptionById(stripe, subId);
}

async function handleInvoicePaymentFailed(stripe: Stripe, invoice: Stripe.Invoice): Promise<void> {
  if (isOrganicPartnerInvoice(invoice)) {
    await handleOrganicPartnerInvoicePaymentIssue(invoice, "failed");
  }
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return;
  await syncSubscriptionById(stripe, subId);
}

export async function POST(req: Request) {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  const signature = req.headers.get("stripe-signature") || "";
  if (!stripe || !secret) {
    return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch (error) {
    return NextResponse.json(
      { error: "invalid_webhook", detail: error instanceof Error ? error.message : "signature_failed" },
      { status: 400 },
    );
  }

  let claimed = false;
  try {
    claimed = await claimStripeWebhookEvent(event.id, event.type);
    if (!claimed) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.product === CASE_MANAGER_PLAN) {
        await handleCaseManagerCheckoutCompleted(session);
      } else if (
        session.metadata?.product === ORGANIC_PARTNER_PLAN ||
        isOrganicPartnerCheckout(session)
      ) {
        await handleOrganicPartnerCheckoutCompleted(session);
      } else {
        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
        if (subscriptionId) {
          await syncSubscriptionById(
            stripe,
            subscriptionId,
            session.client_reference_id || undefined,
          );
        }
      }
    } else if (event.type === "checkout.session.expired") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (
        session.metadata?.product === ORGANIC_PARTNER_PLAN ||
        isOrganicPartnerCheckout(session)
      ) {
        await handleOrganicPartnerCheckoutExpired(session);
      }
    } else if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
      await handleInvoicePaid(stripe, event.data.object as Stripe.Invoice);
    } else if (event.type === "invoice.payment_failed") {
      await handleInvoicePaymentFailed(stripe, event.data.object as Stripe.Invoice);
    } else if (event.type === "invoice.voided") {
      const invoice = event.data.object as Stripe.Invoice;
      if (isOrganicPartnerInvoice(invoice)) {
        await handleOrganicPartnerInvoicePaymentIssue(invoice, "voided");
      }
    } else if (event.type === "invoice.marked_uncollectible") {
      const invoice = event.data.object as Stripe.Invoice;
      if (isOrganicPartnerInvoice(invoice)) {
        await handleOrganicPartnerInvoicePaymentIssue(invoice, "uncollectible");
      }
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const sub = event.data.object as Stripe.Subscription;
      // Prefer a fresh retrieve over the event payload.
      await syncSubscriptionById(stripe, sub.id);
    }
  } catch (error) {
    if (claimed) await releaseStripeWebhookEvent(event.id);
    console.error("[billing] Stripe webhook sync failed:", error);
    return NextResponse.json({ error: "webhook_sync_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
