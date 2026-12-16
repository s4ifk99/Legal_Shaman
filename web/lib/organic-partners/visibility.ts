/**
 * Organic referral partner product visibility.
 * Hidden from the public unless ORGANIC_PARTNER_PUBLIC=true,
 * except for signed-in users whose email is in ORGANIC_PARTNER_PREVIEW_EMAILS.
 */
export function organicPartnerPublic(): boolean {
  return process.env.ORGANIC_PARTNER_PUBLIC?.trim().toLowerCase() === "true";
}

export function organicPartnerPreviewEmails(): string[] {
  return (process.env.ORGANIC_PARTNER_PREVIEW_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function organicPartnerVisibleFor(email: string | null | undefined): boolean {
  if (organicPartnerPublic()) return true;
  if (!email) return false;
  return organicPartnerPreviewEmails().includes(email.trim().toLowerCase());
}

/** Server components / marketing page: show CTA when public, or always when building for preview checks. */
export function organicPartnerOfferVisible(): boolean {
  return organicPartnerPublic();
}
