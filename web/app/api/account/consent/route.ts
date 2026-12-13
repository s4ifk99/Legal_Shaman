import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { recordPrivacyConsent } from "@/lib/chats/store";
import { CHAT_PRIVACY_VERSION } from "@/lib/privacy/chat-disclosure";

/** POST { accept: true }: record privacy consent (existing accounts that signed up before the notice). */
export async function POST(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { accept?: unknown } | null;
  if (body?.accept !== true) return NextResponse.json({ error: "You need to tick the box to continue." }, { status: 400 });
  await recordPrivacyConsent(accountsPrisma, user.id, CHAT_PRIVACY_VERSION);
  return NextResponse.json({ ok: true });
}
