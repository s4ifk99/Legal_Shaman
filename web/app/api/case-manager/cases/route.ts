import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { hasCaseManagerAccess } from "@/lib/case-manager/billing";
import { inboxAddressFor } from "@/lib/case-manager/config";
import { newShortId } from "@/lib/case-manager/outbound";
import { buildShortlist, caseSummaryTextFromChat } from "@/lib/case-manager/shortlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const cases = await accountsPrisma.managedCase.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ cases });
}

/** POST { chatId } — create (or reopen) a draft managed case from an existing advisor chat. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (!(await hasCaseManagerAccess(user.id))) return NextResponse.json({ error: "subscription_required" }, { status: 402 });
  const body = (await req.json().catch(() => ({}))) as { chatId?: string };
  if (!body.chatId) return NextResponse.json({ error: "chat_required" }, { status: 400 });
  const chat = await accountsPrisma.chat.findFirst({ where: { id: body.chatId, userId: user.id } });
  if (!chat) return NextResponse.json({ error: "chat_not_found" }, { status: 404 });

  const existing = await accountsPrisma.managedCase.findFirst({ where: { userId: user.id, chatId: chat.id, status: { not: "closed" } } });
  if (existing) return NextResponse.json({ caseId: existing.id, existing: true });

  const shortId = newShortId();
  const { text, summary } = caseSummaryTextFromChat(chat);
  const state = (chat.state && typeof chat.state === "object" ? chat.state : {}) as Record<string, unknown>;
  const plan = (state.actionPlan && typeof state.actionPlan === "object" ? state.actionPlan : {}) as Record<string, unknown>;
  const shortlist = buildShortlist(chat);
  const mc = await accountsPrisma.managedCase.create({
    data: {
      shortId,
      userId: user.id,
      chatId: chat.id,
      status: "draft",
      mode: "approval",
      title: chat.title,
      area: chat.area,
      town: typeof plan.solicitorLocation === "string" ? plan.solicitorLocation : null,
      caseSummary: summary ? (summary as object) : undefined,
      caseSummaryText: text,
      inboxAddress: inboxAddressFor(shortId),
      services: {
        create: shortlist.map((s, i) => ({
          providerRef: s.providerRef,
          tier: s.tier,
          name: s.name,
          email: s.email,
          phone: s.phone,
          website: s.website,
          reason: s.reason,
          bookingMethod: s.bookingMethod,
          sortOrder: i,
        })),
      },
    },
  });
  return NextResponse.json({ caseId: mc.id });
}
