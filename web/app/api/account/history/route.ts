import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { deleteAllHistory } from "@/lib/chats/store";

/** DELETE: hard delete all of the user's chats, messages and saved cases. */
export async function DELETE(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const result = await deleteAllHistory(accountsPrisma, user.id);
  return NextResponse.json({ ok: true, ...result });
}
