import { USER_SESSION_COOKIE, verifyUserSessionToken } from "@/lib/auth/user-session";

/** Read the signed user_session cookie straight from a Request (no next/headers, testable). */
export function sessionTokenFromRequest(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const p = part.trim();
    const i = p.indexOf("=");
    if (i === -1) continue;
    if (p.slice(0, i).trim() !== USER_SESSION_COOKIE) continue;
    const v = p.slice(i + 1).trim();
    try {
      return decodeURIComponent(v) || null;
    } catch {
      return v || null;
    }
  }
  return null;
}

export async function userIdFromRequest(req: Request): Promise<string | null> {
  const token = sessionTokenFromRequest(req);
  if (!token) return null;
  return verifyUserSessionToken(token);
}

export type ChatUser = {
  id: string;
  email: string;
  name: string;
  privacyConsentAt: Date | null;
  autoDeleteWeekly: boolean;
};

type UserLookupDb = {
  user: {
    findUnique(args: {
      where: { id: string };
      select: { id: true; email: true; name: true; privacyConsentAt: true; autoDeleteWeekly: true };
    }): Promise<ChatUser | null>;
  };
};

/** Signed-in user for API routes, or null. Never touches the DB without a valid signed cookie. */
export async function chatUserFromRequest(req: Request, db?: UserLookupDb): Promise<ChatUser | null> {
  const userId = await userIdFromRequest(req);
  if (!userId) return null;
  const client: UserLookupDb = db ?? ((await import("@/lib/db/accounts")).accountsPrisma as unknown as UserLookupDb);
  try {
    return await client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, privacyConsentAt: true, autoDeleteWeekly: true },
    });
  } catch (err) {
    console.error("[auth] chatUserFromRequest failed:", err);
    return null;
  }
}

export function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}
