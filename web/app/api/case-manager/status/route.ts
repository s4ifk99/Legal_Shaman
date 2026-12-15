import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { caseManagerBillingConfigured, getCaseManagerAccess } from "@/lib/case-manager/billing";
import { accountsPrisma } from "@/lib/db/accounts";
import { caseManagerVisibleFor } from "@/lib/case-manager/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, active: false, visible: caseManagerVisibleFor(null) });
  const access = await getCaseManagerAccess(user.id);
  const cases = access.active
    ? await accountsPrisma.managedCase.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, status: true, mode: true, updatedAt: true } })
    : [];
  return NextResponse.json({ signedIn: true, visible: caseManagerVisibleFor(user.email) || access.active, ...access, billingConfigured: caseManagerBillingConfigured(), cases });
}
