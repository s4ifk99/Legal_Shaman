import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { createPortalSession } from "@/lib/case-manager/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cancel or manage the subscription in the Stripe customer portal. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  try {
    const url = await createPortalSession(user.id, new URL(req.url).origin);
    if (!url) return NextResponse.json({ error: "no_subscription" }, { status: 404 });
    return NextResponse.json({ url });
  } catch (error) {
    console.error("[case-manager] portal failed:", error);
    return NextResponse.json({ error: "portal_failed" }, { status: 502 });
  }
}
