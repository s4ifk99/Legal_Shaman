import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { caseManagerVisibleFor } from "@/lib/case-manager/visibility";
import { hasCaseManagerAccess } from "@/lib/case-manager/billing";

export const dynamic = "force-dynamic";

/** Hidden unless CASE_MANAGER_PUBLIC=true, the user is a preview user, or they already subscribe. */
export default async function CaseManagerLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (caseManagerVisibleFor(user?.email)) return <>{children}</>;
  if (user && (await hasCaseManagerAccess(user.id).catch(() => false))) return <>{children}</>;
  notFound();
}
