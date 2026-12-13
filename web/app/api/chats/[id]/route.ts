import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { deleteChat, getChatWithMessages, saveChatState } from "@/lib/chats/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const chat = await getChatWithMessages(accountsPrisma, user.id, id);
  if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ chat });
}

/** PUT { state, caseId? }: save the resume snapshot. */
export async function PUT(req: Request, ctx: Ctx) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { state?: unknown; caseId?: string | null } | null;
  if (!body || body.state === undefined) return NextResponse.json({ error: "state required" }, { status: 400 });
  const ok = await saveChatState(accountsPrisma, user.id, id, body.state, body.caseId ?? null);
  if (!ok) return NextResponse.json({ error: "Not found or too large" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** DELETE: hard delete this chat, its messages and its linked case. */
export async function DELETE(req: Request, ctx: Ctx) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const { id } = await ctx.params;
  const ok = await deleteChat(accountsPrisma, user.id, id);
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
