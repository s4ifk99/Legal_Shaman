import { NextResponse } from "next/server";
import { chatUserFromRequest } from "@/lib/auth/request-user";
import { accountsPrisma } from "@/lib/db/accounts";
import { createDeletionRequest } from "@/lib/chats/store";
import { sendEmail } from "@/lib/email/send";
import { isEmailConfigured } from "@/lib/email/config";
import { adminEmailsFromEnv } from "@/lib/admin/admin-users";

/** POST { details? }: record an "ask us to delete my data" request and notify the team when email is set up. */
export async function POST(req: Request) {
  const user = await chatUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { details?: unknown } | null;
  const details = typeof body?.details === "string" ? body.details.trim().slice(0, 4000) : null;
  const row = await createDeletionRequest(accountsPrisma, { userId: user.id, email: user.email, details });

  const to = process.env.DATA_REQUESTS_EMAIL?.trim() || adminEmailsFromEnv()[0];
  if (to && isEmailConfigured()) {
    const sent = await sendEmail({
      to,
      replyTo: user.email,
      subject: "Data deletion request " + row.id,
      text:
        "A user has asked us to delete their data.\n\n" +
        "Request: " + row.id + "\nUser id: " + user.id + "\nEmail: " + user.email + "\n" +
        "Details: " + (details || "(none)") + "\n\nReview it in /admin/usage.",
    }).catch(() => ({ ok: false as const, error: "send failed" }));
    if (sent.ok) {
      await accountsPrisma.dataDeletionRequest.update({ where: { id: row.id }, data: { emailedAt: new Date() } });
    }
  }
  return NextResponse.json({ ok: true, id: row.id });
}
