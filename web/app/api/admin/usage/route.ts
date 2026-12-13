import { NextResponse } from "next/server";
import { accountsPrisma } from "@/lib/db/accounts";
import { requireUsageAdmin } from "@/lib/admin/usage-gate";
import { searchUsers, usageStats } from "@/lib/chats/usage";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await requireUsageAdmin(req);
  if ("response" in gate) return gate.response;
  const q = new URL(req.url).searchParams.get("q") || "";
  const [stats, users] = await Promise.all([usageStats(accountsPrisma), searchUsers(accountsPrisma, q)]);
  return NextResponse.json({ stats, users });
}
