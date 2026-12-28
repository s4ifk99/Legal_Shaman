import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { listInboxThreadsForUser, parseInboxFilter } from "@/lib/messages/load-inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/messages?filter=all|replied|awaiting — list outreach threads for the signed-in user. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const url = new URL(req.url);
  const filter = parseInboxFilter(url.searchParams.get("filter"));
  const threads = await listInboxThreadsForUser(user.id, filter);
  return NextResponse.json({ threads, filter });
}
