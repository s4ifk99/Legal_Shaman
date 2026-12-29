/** Confirmed from https://substack.com/@legalshaman → publication host. */
export const SUBSTACK_PUBLICATION_URL = "https://legalshaman.substack.com";
export const SUBSTACK_FREE_SUBSCRIBE_URL = `${SUBSTACK_PUBLICATION_URL}/api/v1/free`;
export const SUBSTACK_EMBED_URL = `${SUBSTACK_PUBLICATION_URL}/embed`;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidNewsletterEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim()) && email.trim().length <= 254;
}

export function normalizeNewsletterEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Prefills the real `email` field on Substack's subscribe page. */
export function substackSubscribeUrl(email: string): string {
  const normalized = normalizeNewsletterEmail(email);
  const url = new URL("/subscribe", SUBSTACK_PUBLICATION_URL);
  url.searchParams.set("email", normalized);
  return url.toString();
}
