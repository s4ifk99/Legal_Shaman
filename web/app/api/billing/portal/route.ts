import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/get-current-user";
import { createBillingPortalSession } from "@/lib/billing/portal";
import { stripeClient } from "@/lib/billing/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Authenticated Stripe Customer Portal session for the signed-in user's Stripe customer
 * (B2C billing_subscriptions or Case Manager).
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  if (!stripeClient()) {
    return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as { returnPath?: string };
  const returnPath =
    typeof body.returnPath === "string" && body.returnPath.startsWith("/")
      ? body.returnPath
      : "/account";

  try {
    const portal = await createBillingPortalSession({
      userId: user.id,
      origin: new URL(req.url).origin,
      returnPath,
    });
    return NextResponse.json({ url: portal.url, source: portal.source });
  } catch (error) {
    const code =
      error instanceof Error && "code" in error
        ? String((error as Error & { code?: string }).code || "")
        : "";
    const message = error instanceof Error ? error.message : "";
    if (code === "no_stripe_customer" || message === "no_stripe_customer") {
      return NextResponse.json(
        {
          error: "no_stripe_customer",
          message: "No Stripe customer is linked to this account yet. Complete checkout first.",
        },
        { status: 404 },
      );
    }
    console.error("[billing] portal failed:", error);
    return NextResponse.json({ error: "portal_failed" }, { status: 502 });
  }
}
