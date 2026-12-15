import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { getCaseManagerAccess } from "@/lib/case-manager/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const mc = await accountsPrisma.managedCase.findFirst({
    where: { id, userId: user.id },
    include: {
      services: { orderBy: { sortOrder: "asc" } },
      messages: { orderBy: { createdAt: "asc" } },
      authorities: { orderBy: { signedAt: "desc" }, take: 1 },
    },
  });
  if (!mc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const refs = mc.services.map((s) => s.providerRef);
  const profiles = refs.length ? await accountsPrisma.serviceProfile.findMany({ where: { providerRef: { in: refs } } }) : [];
  const access = await getCaseManagerAccess(user.id);
  return NextResponse.json({ case: mc, profiles, subscriptionActive: access.active, clientEmail: user.email });
}

/** PATCH { availability?, contactPreference?, town? } */
export async function PATCH(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const mc = await accountsPrisma.managedCase.findFirst({ where: { id, userId: user.id } });
  if (!mc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { availability?: string; contactPreference?: string; town?: string };
  await accountsPrisma.managedCase.update({
    where: { id },
    data: {
      ...(typeof body.availability === "string" ? { availability: body.availability.slice(0, 1000) } : {}),
      ...(typeof body.town === "string" ? { town: body.town.slice(0, 255) } : {}),
      ...(body.contactPreference === "direct" || body.contactPreference === "inbox_only" ? { contactPreference: body.contactPreference } : {}),
    },
  });
  return NextResponse.json({ ok: true });
}
