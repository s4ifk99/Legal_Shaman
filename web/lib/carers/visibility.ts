import { getCurrentUser } from "@/lib/auth/get-current-user";

/**
 * Carers hub / draft guides visibility.
 * Hidden from the public unless CARERS_HUB_PUBLIC=true,
 * except for signed-in users whose email is in CARERS_PREVIEW_EMAILS,
 * or when the request carries ?preview=1 (tender / internal demos).
 */
export function carersHubPublic(): boolean {
  return process.env.CARERS_HUB_PUBLIC?.trim().toLowerCase() === "true";
}

export function carersPreviewEmails(): string[] {
  return (process.env.CARERS_PREVIEW_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function carersVisibleFor(email: string | null | undefined): boolean {
  if (carersHubPublic()) return true;
  if (!email) return false;
  return carersPreviewEmails().includes(email.trim().toLowerCase());
}

export function carersPreviewQueryAllowed(preview: string | null | undefined): boolean {
  if (!preview) return false;
  const v = preview.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Server components: public flag, preview query, or signed-in preview email. */
export async function canPreviewCarersHub(
  previewParam: string | null | undefined,
): Promise<boolean> {
  if (carersHubPublic()) return true;
  if (carersPreviewQueryAllowed(previewParam)) return true;
  const user = await getCurrentUser();
  return carersVisibleFor(user?.email);
}
