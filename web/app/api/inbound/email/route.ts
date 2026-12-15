import { NextResponse } from "next/server";
import { handleInboundEmail } from "@/lib/case-manager/inbound";
import { parseInbound } from "@/lib/case-manager/inbound-parse";
import { verifySvixSignature } from "@/lib/case-manager/webhook-verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Inbound case email webhook (Resend Inbound, or a Cloudflare Email Worker posting JSON). */
export async function POST(req: Request) {
  const raw = await req.text();
  const resendSecret = process.env.RESEND_INBOUND_WEBHOOK_SECRET?.trim();
  const cfSecret = process.env.CASE_MANAGER_INBOUND_SECRET?.trim();
  const hasSvix = Boolean(req.headers.get("svix-signature"));

  if (hasSvix || resendSecret) {
    if (!resendSecret) return NextResponse.json({ error: "inbound_not_configured" }, { status: 503 });
    const ok = verifySvixSignature({
      secret: resendSecret,
      id: req.headers.get("svix-id"),
      timestamp: req.headers.get("svix-timestamp"),
      signature: req.headers.get("svix-signature"),
      body: raw,
    });
    if (!ok) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  } else if (cfSecret) {
    if (req.headers.get("x-inbound-secret") !== cfSecret) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  } else {
    return NextResponse.json({ error: "inbound_not_configured" }, { status: 503 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const type = (payload as { type?: string })?.type;
  if (type && type !== "email.received") return NextResponse.json({ received: true, ignored: type });
  const mail = parseInbound(payload);
  if (!mail) return NextResponse.json({ error: "unparseable" }, { status: 422 });
  try {
    const outcome = await handleInboundEmail(mail);
    return NextResponse.json({ received: true, ...outcome });
  } catch (error) {
    console.error("[case-manager] inbound failed:", error);
    return NextResponse.json({ error: "inbound_failed" }, { status: 500 });
  }
}
