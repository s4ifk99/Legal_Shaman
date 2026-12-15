/**
 * Case Manager visibility gate. Hidden from the public unless CASE_MANAGER_PUBLIC=true,
 * except for signed-in users whose email is listed in CASE_MANAGER_PREVIEW_EMAILS.
 */
export function caseManagerPublic(): boolean {
  return process.env.CASE_MANAGER_PUBLIC?.trim().toLowerCase() === "true";
}

export function previewEmails(): string[] {
  return (process.env.CASE_MANAGER_PREVIEW_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function caseManagerVisibleFor(email: string | null | undefined): boolean {
  if (caseManagerPublic()) return true;
  if (!email) return false;
  return previewEmails().includes(email.trim().toLowerCase());
}
