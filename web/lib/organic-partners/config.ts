/** Organic referral partner product. Safe to import from tests (no server-only). */

import {
  DEFAULT_FIRM_PLAN,
  FIRM_PLAN_IDS,
  FIRM_PLAN_META,
  type FirmPlanId,
} from "@/lib/billing/prices";

/** Stable Stripe metadata product key (not a price). */
export const ORGANIC_PARTNER_PLAN = "organic_referral_partner_299";
/** Default Organic Leads annual copy. */
export const ORGANIC_PARTNER_PRICE_LABEL = FIRM_PLAN_META.standard.priceLabel;
/** Net of VAT for Organic Leads annual, in pence. */
export const ORGANIC_PARTNER_UNIT_AMOUNT_PENCE = 49900;
export const ORGANIC_PARTNER_TERM_MONTHS = 12;
/** Send renewal reminder this many days before endsAt. */
export const ORGANIC_PARTNER_RENEWAL_DAYS = 30;

export { DEFAULT_FIRM_PLAN, FIRM_PLAN_IDS, FIRM_PLAN_META, type FirmPlanId };

export const FIRM_CHECKOUT_PLANS = FIRM_PLAN_IDS.map((id) => ({
  id,
  label: FIRM_PLAN_META[id].label,
  priceLabel: FIRM_PLAN_META[id].priceLabel,
  blurb: FIRM_PLAN_META[id].blurb,
}));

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
