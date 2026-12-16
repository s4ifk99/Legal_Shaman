import { NextResponse } from "next/server";
import { recordOrganicPartnerClick } from "@/lib/organic-partners/billing";
import { organicPartnerPublic } from "@/lib/organic-partners/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Referral click counter + redirect to the partner website. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!organicPartnerPublic()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const { id } = await ctx.params;
  const partnerId = String(id || "").trim();
  if (!partnerId || partnerId.length > 64) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const dest = await recordOrganicPartnerClick(partnerId);
  if (!dest) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.redirect(dest, 302);
}
