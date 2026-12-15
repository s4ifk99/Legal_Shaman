import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripeClient } from "@/lib/billing/stripe";
import { handleCaseManagerCheckoutCompleted, isCaseManagerSubscription, syncCaseManagerSubscription } from "@/lib/case-manager/billing";
import { CASE_MANAGER_PLAN } from "@/lib/case-manager/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dedicated Stripe webhook for Case Manager. Events: checkout.session.completed, customer.subscription.updated/deleted. */
export async function POST(req: Request) {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_CASE_MANAGER_WEBHOOK_SECRET?.trim() || process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  if (!stripe || !secret) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") || "", secret);
  } catch {
    return NextResponse.json({ error: "invalid_webhook" }, { status: 400 });
  }
  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.product === CASE_MANAGER_PLAN) await handleCaseManagerCheckoutCompleted(session);
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const sub = event.data.object as Stripe.Subscription;
      if (isCaseManagerSubscription(sub)) await syncCaseManagerSubscription(sub);
    }
  } catch (error) {
    console.error("[case-manager] webhook sync failed:", error);
    return NextResponse.json({ error: "webhook_sync_failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
