import { NextResponse } from "next/server";
import { accountsPrisma } from "@/lib/db/accounts";
import { requireUsageAdmin } from "@/lib/admin/usage-gate";

export const dynamic = "force-dynamic";

/**
 * Read-only JSON for a user's Ask the Shaman chats / transcript.
 * Auth: `x-admin-secret` or signed-in ADMIN_EMAILS session (see requireUsageAdmin).
 *
 * GET /api/admin/usage/users/:id?chat=<chatId>
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireUsageAdmin(req);
  if ("response" in gate) return gate.response;

  const { id } = await ctx.params;
  const chatId = new URL(req.url).searchParams.get("chat") || undefined;

  const user = await accountsPrisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      autoDeleteWeekly: true,
      privacyConsentAt: true,
    },
  });
  if (!user) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const chats = await accountsPrisma.chat.findMany({
    where: { userId: id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, area: true, messageCount: true, updatedAt: true },
  });

  const openId = chatId || chats[0]?.id;
  const open = openId
    ? await accountsPrisma.chat.findFirst({
        where: { id: openId, userId: id },
        select: {
          id: true,
          title: true,
          area: true,
          summary: true,
          routing: true,
          messageCount: true,
          updatedAt: true,
          messages: {
            orderBy: { createdAt: "asc" },
            select: { id: true, role: true, content: true, createdAt: true },
          },
        },
      })
    : null;

  return NextResponse.json({
    user: {
      ...user,
      createdAt: user.createdAt.toISOString(),
      privacyConsentAt: user.privacyConsentAt ? user.privacyConsentAt.toISOString() : null,
    },
    chats: chats.map((c) => ({
      ...c,
      updatedAt: c.updatedAt.toISOString(),
    })),
    open: open
      ? {
          id: open.id,
          title: open.title,
          area: open.area,
          summary: open.summary,
          routing: open.routing,
          messageCount: open.messageCount,
          updatedAt: open.updatedAt.toISOString(),
          messages: open.messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            createdAt: m.createdAt.toISOString(),
          })),
        }
      : null,
  });
}
