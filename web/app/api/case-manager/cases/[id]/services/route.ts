import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { draftEnquiries } from "@/lib/case-manager/outbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST { serviceId } approve a queued service later, or { name, email? } add your own. Always needs the client's OK. */
export async function POST(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const mc = await accountsPrisma.managedCase.findFirst({ where: { id, userId: user.id } });
  if (!mc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { serviceId?: string; approve?: boolean; name?: string; email?: string };
  const approvedCount = await accountsPrisma.caseService.count({ where: { managedCaseId: id, approved: true } });
  if (b.approve !== false && approvedCount >= 10) return NextResponse.json({ error: "too_many_services", limit: 10 }, { status: 400 });

  if (b.serviceId) {
    await accountsPrisma.caseService.updateMany({ where: { id: b.serviceId, managedCaseId: id }, data: { approved: b.approve !== false, approvedAt: b.approve !== false ? new Date() : null } });
  } else if (b.name?.trim()) {
    const name = b.name.trim().slice(0, 500);
    const email = b.email && /.+@.+\..+/.test(b.email) ? b.email.trim().toLowerCase() : null;
    const ref = "custom:" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await accountsPrisma.caseService.upsert({
      where: { managedCaseId_providerRef: { managedCaseId: id, providerRef: ref } },
      create: { managedCaseId: id, providerRef: ref, tier: "custom", name, email, bookingMethod: email ? "email" : "unknown", reason: "Added by you", approved: true, approvedAt: new Date(), sortOrder: 100 },
      update: { approved: true, approvedAt: new Date() },
    });
  } else {
    return NextResponse.json({ error: "service_required" }, { status: 400 });
  }
  const drafts = mc.status === "active" || mc.status === "waiting_client" ? await draftEnquiries(id) : { drafted: 0, howToBook: 0 };
  return NextResponse.json({ ok: true, ...drafts });
}
