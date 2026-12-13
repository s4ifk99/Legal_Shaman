import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { clearUserSessionCookie } from "@/lib/auth/user-session";
import { deleteAccount } from "@/lib/chats/store";

/** DELETE { confirm: "DELETE" }: hard delete the account and everything linked to it. */
export async function DELETE(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
  await deleteAccount(accountsPrisma, user.id);
  await clearUserSessionCookie();
  return NextResponse.json({ ok: true });
}
