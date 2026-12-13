import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { importLocalChat, latestChat, listChats } from "@/lib/chats/store";

export const dynamic = "force-dynamic";

/** GET: the user's chats (newest first). ?latest=1 returns the newest chat with its resume state. */
export async function GET(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (new URL(req.url).searchParams.get("latest")) {
    const chat = await latestChat(accountsPrisma, user.id);
    return NextResponse.json({
      chat: chat ? { id: chat.id, caseId: chat.caseId, state: chat.state, updatedAt: chat.updatedAt } : null,
    });
  }
  return NextResponse.json({ chats: await listChats(accountsPrisma, user.id) });
}

/** POST { state, caseId? }: import a chat that was started locally before sign-in. */
export async function POST(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (!user.privacyConsentAt) return NextResponse.json({ error: "consent_required" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { state?: unknown; caseId?: string | null } | null;
  if (!body?.state) return NextResponse.json({ error: "state required" }, { status: 400 });
  const chat = await importLocalChat(accountsPrisma, user.id, body.state, body.caseId ?? null);
  return NextResponse.json({ chatId: chat.id });
}
