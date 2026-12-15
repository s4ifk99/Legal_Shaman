import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { hasCaseManagerAccess } from "@/lib/case-manager/billing";
import {
  AUTHORITY_TEXT,
  AUTHORITY_VERSION,
  CONSENT_TEXT,
  CONSENT_VERSION,
  SELF_DRIVING_ACK_VERSION,
  isCaseMode,
} from "@/lib/case-manager/config";
import { canChooseMode } from "@/lib/case-manager/rules";
import { draftEnquiries, runOutboundTick } from "@/lib/case-manager/outbound";
import { refreshCaseProfiles } from "@/lib/case-manager/site-reader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST {
 *   approvedServiceIds: string[],
 *   customServices?: { name, email?, website?, phone? }[],
 *   availability?, contactPreference?: "inbox_only" | "direct",
 *   signedName, agreeAuthority: true, agreeShare: true,
 *   mode: "approval" | "self_driving", selfDrivingAck?: boolean
 * }
 * Records the approved shortlist, the signed authority and the mode, then drafts enquiries.
 */
export async function POST(req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (!(await hasCaseManagerAccess(user.id))) return NextResponse.json({ error: "subscription_required" }, { status: 402 });
  const { id } = await ctx.params;
  const mc = await accountsPrisma.managedCase.findFirst({ where: { id, userId: user.id }, include: { services: true } });
  if (!mc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (mc.status !== "draft" && mc.status !== "awaiting_approval") return NextResponse.json({ error: "already_started" }, { status: 409 });

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const approvedIds = Array.isArray(b.approvedServiceIds) ? b.approvedServiceIds.filter((x): x is string => typeof x === "string") : [];
  const custom = Array.isArray(b.customServices) ? (b.customServices as Record<string, unknown>[]) : [];
  const signedName = typeof b.signedName === "string" ? b.signedName.trim() : "";
  const mode = isCaseMode(b.mode) ? b.mode : "approval";
  const contactPreference = b.contactPreference === "direct" ? "direct" : "inbox_only";

  if (b.agreeAuthority !== true || b.agreeShare !== true) return NextResponse.json({ error: "consent_required" }, { status: 400 });
  if (signedName.length < 2) return NextResponse.json({ error: "signature_required" }, { status: 400 });
  const modeCheck = canChooseMode(mode, b.selfDrivingAck === true);
  if (!modeCheck.ok) return NextResponse.json({ error: modeCheck.error }, { status: 400 });

  const now = new Date();
  for (const c of custom.slice(0, 5)) {
    const name = typeof c.name === "string" ? c.name.trim().slice(0, 500) : "";
    if (!name) continue;
    const email = typeof c.email === "string" && /.+@.+\..+/.test(c.email) ? c.email.trim().toLowerCase() : null;
    await accountsPrisma.caseService.upsert({
      where: { managedCaseId_providerRef: { managedCaseId: id, providerRef: "custom:" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-") } },
      create: {
        managedCaseId: id,
        providerRef: "custom:" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        tier: "custom",
        name,
        email,
        website: typeof c.website === "string" ? c.website.slice(0, 1000) : null,
        phone: typeof c.phone === "string" ? c.phone.slice(0, 64) : null,
        bookingMethod: email ? "email" : "unknown",
        reason: "Added by you",
        approved: true,
        approvedAt: now,
        sortOrder: 100,
      },
      update: { approved: true, approvedAt: now },
    });
  }
  await accountsPrisma.caseService.updateMany({ where: { managedCaseId: id, id: { in: approvedIds } }, data: { approved: true, approvedAt: now } });
  await accountsPrisma.caseService.updateMany({ where: { managedCaseId: id, id: { notIn: approvedIds }, tier: { not: "custom" } }, data: { approved: false, approvedAt: null } });

  const approved = await accountsPrisma.caseService.findMany({ where: { managedCaseId: id, approved: true } });
  if (!approved.length) return NextResponse.json({ error: "no_services_approved" }, { status: 400 });
  if (approved.length > 10) return NextResponse.json({ error: "too_many_services", limit: 10 }, { status: 400 });

  const authorityText = [AUTHORITY_TEXT, CONSENT_TEXT, "Services: " + approved.map((s) => s.name).join("; "), "Signed: " + signedName].join("\n");
  await accountsPrisma.authority.create({
    data: {
      managedCaseId: id,
      version: AUTHORITY_VERSION,
      consentTextVersion: CONSENT_VERSION,
      authorityText,
      textHash: createHash("sha256").update(authorityText).digest("hex"),
      signedName,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      servicesConsented: approved.map((s) => ({ id: s.id, providerRef: s.providerRef, name: s.name })),
      contactPreference,
      mode,
      selfDrivingAck: mode === "self_driving",
      selfDrivingAckAt: mode === "self_driving" ? now : null,
      selfDrivingAckVersion: mode === "self_driving" ? SELF_DRIVING_ACK_VERSION : null,
    },
  });
  await accountsPrisma.managedCase.update({
    where: { id },
    data: {
      status: "active",
      mode,
      modeChangedAt: now,
      contactPreference,
      ...(typeof b.availability === "string" ? { availability: b.availability.slice(0, 1000) } : {}),
    },
  });
  // Read service websites for "How to book" details (bounded; failures are ignored).
  await Promise.race([refreshCaseProfiles(id), new Promise((r) => setTimeout(r, 25_000))]).catch(() => undefined);
  const drafts = await draftEnquiries(id);
  if (mode === "self_driving") await runOutboundTick();
  return NextResponse.json({ ok: true, ...drafts });
}
