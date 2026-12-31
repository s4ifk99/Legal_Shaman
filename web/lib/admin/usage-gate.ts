import { chatUserFromRequest, type ChatUser } from "@/lib/auth/request-user";
import { isAdminEmail } from "@/lib/admin/admin-users";
import { adminSecretHeaderMatches } from "@/lib/admin/auth";

export type UsageAdminOk = { ok: true; user?: ChatUser };
export type UsageAdminDenied = { response: Response };

/**
 * Gate for read-only usage / chat transcript admin APIs.
 * Allows either:
 * - a valid `x-admin-secret` header (timing-safe vs ADMIN_SECRET; fail closed if unset), or
 * - a signed-in user whose email is on ADMIN_EMAILS.
 * Does not grant write access; callers must only use this on GET handlers.
 */
export async function requireUsageAdmin(
  req: Request,
  lookup: (req: Request) => Promise<ChatUser | null> = (r) => chatUserFromRequest(r),
): Promise<UsageAdminOk | UsageAdminDenied> {
  if (adminSecretHeaderMatches(req)) {
    return { ok: true };
  }

  const user = await lookup(req);
  if (!user) return { response: Response.json({ error: "auth_required" }, { status: 401 }) };
  if (!isAdminEmail(user.email)) return { response: Response.json({ error: "forbidden" }, { status: 403 }) };
  return { ok: true, user };
}
