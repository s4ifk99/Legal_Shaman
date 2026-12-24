/** Organic referral partner product. Safe to import from tests (no server-only). */

export const ORGANIC_PARTNER_PLAN = "organic_referral_partner_299";
export const ORGANIC_PARTNER_PRICE_LABEL = "£299 + VAT";
/** Net of VAT, in pence. Gross with 20% VAT: £358.80. */
export const ORGANIC_PARTNER_UNIT_AMOUNT_PENCE = 29900;
export const ORGANIC_PARTNER_TERM_MONTHS = 12;
/** Send renewal reminder this many days before endsAt. */
export const ORGANIC_PARTNER_RENEWAL_DAYS = 30;

export const ORGANIC_PARTNER_STATUSES = [
  "pending",
  "active",
  "expired",
  "cancelled",
  "unpaid",
] as const;
export type OrganicPartnerStatus = (typeof ORGANIC_PARTNER_STATUSES)[number];

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.legalshaman.com").replace(
    /\/+$/,
    "",
  );
}

export function organicPartnerCronSecretOk(req: Request): boolean {
  const secret = process.env.ORGANIC_PARTNER_CRON_SECRET?.trim();
  if (!secret) return false;
  const header = req.headers.get("authorization") || "";
  return header === "Bearer " + secret;
}

/** Stored on pending partner rows created via "Request invoice" on /for-firms. */
export const ORGANIC_PARTNER_INVOICE_REQUEST_BLURB = "Invoice request from /for-firms.";

export function isOrganicPartnerInvoiceRequestBlurb(blurb: string | null | undefined): boolean {
  return Boolean(blurb?.includes(ORGANIC_PARTNER_INVOICE_REQUEST_BLURB));
}

/** MatterType-compatible practice area slugs partners may list. */
export const ORGANIC_PARTNER_PRACTICE_AREAS = [
  "immigration",
  "personal_injury",
  "housing",
  "conveyancing",
  "employment",
  "family",
  "debt",
  "consumer",
  "crime",
  "other",
] as const;
