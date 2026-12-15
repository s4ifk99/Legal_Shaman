import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { caseManagerBillingConfigured, createCaseManagerCheckout, getCaseManagerAccess } from "@/lib/case-manager/billing";

import { caseManagerVisibleFor } from "@/lib/case-manager/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { chatId?, immediateStart: true } — the client must expressly ask for immediate start (CCR 14-day rules). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (!caseManagerVisibleFor(user.email)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { chatId?: string; immediateStart?: boolean };
  if (body.immediateStart !== true) return NextResponse.json({ error: "immediate_start_consent_required" }, { status: 400 });
  if ((await getCaseManagerAccess(user.id)).active) return NextResponse.json({ error: "already_subscribed" }, { status: 409 });
  if (!caseManagerBillingConfigured()) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  try {
    const session = await createCaseManagerCheckout({
      userId: user.id,
      email: user.email,
      origin: new URL(req.url).origin,
      chatId: typeof body.chatId === "string" ? body.chatId : null,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[case-manager] checkout failed:", error);
    return NextResponse.json({ error: "checkout_failed" }, { status: 502 });
  }
}
