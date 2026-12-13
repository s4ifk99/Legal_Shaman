import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { setAutoDeleteWeekly } from "@/lib/chats/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  return NextResponse.json({
    autoDeleteWeekly: user.autoDeleteWeekly,
    privacyConsented: Boolean(user.privacyConsentAt),
    email: user.email,
    name: user.name,
  });
}

/** PATCH { autoDeleteWeekly: boolean } */
export async function PATCH(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { autoDeleteWeekly?: unknown } | null;
  if (typeof body?.autoDeleteWeekly !== "boolean") {
    return NextResponse.json({ error: "autoDeleteWeekly must be true or false" }, { status: 400 });
  }
  const autoDeleteWeekly = await setAutoDeleteWeekly(accountsPrisma, user.id, body.autoDeleteWeekly);
  return NextResponse.json({ autoDeleteWeekly });
}
