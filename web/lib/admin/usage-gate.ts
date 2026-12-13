import { chatUserFromRequest, type ChatUser } from "@/lib/auth/request-user";
import { isAdminEmail } from "@/lib/admin/admin-users";

/** 401 when signed out, 403 when signed in but not on ADMIN_EMAILS, else the admin user. */
export async function requireUsageAdmin(
  req: Request,
  lookup: (req: Request) => Promise<ChatUser | null> = (r) => chatUserFromRequest(r),
): Promise<{ user: ChatUser } | { response: Response }> {
  const user = await lookup(req);
  if (!user) return { response: Response.json({ error: "auth_required" }, { status: 401 }) };
  if (!isAdminEmail(user.email)) return { response: Response.json({ error: "forbidden" }, { status: 403 }) };
  return { user };
}
