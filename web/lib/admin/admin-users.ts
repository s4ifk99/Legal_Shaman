/**
 * Admin users for the account usage view: comma-separated ADMIN_EMAILS allowlist.
 * (The /admin area is additionally behind ADMIN_SECRET via middleware.)
 */
export function adminEmailsFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  return (env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(
  email: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!email) return false;
  return adminEmailsFromEnv(env).includes(email.trim().toLowerCase());
}
