/** Case Manager configuration. Safe to import from tests (no server-only). */

import { B2C_CASE_MANAGER_META } from "@/lib/billing/prices";

export const CASE_MANAGER_PLAN = "case_manager_949";
/** Billing catalogue label (plan name on upgrade / account copy). */
export const CASE_MANAGER_CATALOGUE_LABEL = B2C_CASE_MANAGER_META.label;
/** Catalogue: £11.99/month inc VAT (lookup ls_b2c_case_manager_monthly_gbp). */
export const CASE_MANAGER_PRICE_LABEL = B2C_CASE_MANAGER_META.priceLabel;
/** Approved billing / plan product description (verbatim). */
export const CASE_MANAGER_BLURB = B2C_CASE_MANAGER_META.blurb;
/** Short user-facing product name (running text, buttons, emails). */
export const CASE_MANAGER_DISPLAY_NAME = "SIA";
/** Fuller intro form for headings: SIA (Shaman Interactive Agent). */
export const CASE_MANAGER_DISPLAY_NAME_FULL = "SIA (Shaman Interactive Agent)";

/** From display for client-facing SIA mail. */
export function caseManagerFromHeader(inboxAddress: string): string {
  return "Legal Shaman SIA <" + inboxAddress + ">";
}

export const CAPS = {
  servicesPerCasePerMonth: 10,
  emailsPerCasePerMonth: 30,
  enquiriesPerServicePerDay: 1,
} as const;

/** Self Driving: first message to each new service is held this long so the client can cancel. */
export const FIRST_CONTACT_HOLD_MS = 15 * 60 * 1000;
/** Approval mode: remind the client when a draft has waited this long. */
export const APPROVAL_REMINDER_MS = 48 * 60 * 60 * 1000;

export const AUTHORITY_VERSION = "loa-2026-12-15";
export const CONSENT_VERSION = "share-2026-12-15";
export const SELF_DRIVING_ACK_VERSION = "sd-ack-2026-12-15";

export const AUTHORITY_TEXT =
  "I authorise Legal Shaman to contact the services below on my behalf to request appointments, costs and initial guidance.";
export const CONSENT_TEXT =
  "I agree that Legal Shaman may share my name, my contact preference and my case summary with the services I have approved.";
export const SELF_DRIVING_ACK_TEXT =
  "I understand my Personal Agent will email the services I approved, chase them and answer simple logistics questions, and will copy me on every email it sends. It will never contact a service I did not approve, share anything I did not agree to, accept an appointment, agree a fee or pay. It will stop and ask me if a service wants new personal details or a reply is urgent, unclear or sensitive. The first email to each new service waits 15 minutes so I can cancel it.";

export type CaseMode = "self_driving" | "approval";
export function isCaseMode(v: unknown): v is CaseMode {
  return v === "self_driving" || v === "approval";
}

export function caseManagerDomain(): string {
  return process.env.CASE_MANAGER_EMAIL_DOMAIN?.trim() || "cases.legalshaman.com";
}

export function inboxAddressFor(shortId: string): string {
  return "case-" + shortId + "@" + caseManagerDomain();
}

/** Extract the short id from any recipient like "Name <case-abc123@cases.legalshaman.com>". */
/** Per-service reply address: case-<shortId>.<serviceKey>@domain */
export function serviceReplyAddress(shortId: string, serviceId: string): string {
  return "case-" + shortId + "." + serviceId.toLowerCase().replace(/^c/, "") + "@" + caseManagerDomain();
}

/** Parse case-<shortId>[.<serviceKey>]@domain from a recipient. */
export function parseCaseAddress(address: string): { shortId: string; serviceKey: string | null } | null {
  const re = new RegExp("case-([a-z0-9]{6,16})(?:\.([a-z0-9]{6,40}))?@" + caseManagerDomain().replace(/\./g, "\\."), "i");
  const m = address.match(re);
  return m ? { shortId: m[1].toLowerCase(), serviceKey: m[2] ? m[2].toLowerCase() : null } : null;
}

export function shortIdFromAddress(address: string): string | null {
  const re = new RegExp("case-([a-z0-9]{6,16})@" + caseManagerDomain().replace(/\./g, "\\."), "i");
  const m = address.match(re);
  return m ? m[1].toLowerCase() : null;
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.legalshaman.com").replace(/\/+$/, "");
}

/** Master switch for ALL Case Manager email (to services and to clients). Off unless "true". */
export function caseManagerSendEnabled(): boolean {
  return process.env.CASE_MANAGER_SEND_ENABLED?.trim().toLowerCase() === "true";
}

const TEST_ADDRESS = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net)|resend\.dev|[a-z0-9-]+\.test)$/i;

/**
 * Outside production, or whenever CASE_MANAGER_TEST_ONLY is not "false" outside production,
 * only test addresses may receive email. In production, test-only applies unless
 * CASE_MANAGER_ALLOW_REAL_RECIPIENTS=true is set explicitly.
 */
export function recipientAllowed(address: string): boolean {
  const addr = (address.match(/<([^>]+)>/)?.[1] || address).trim().toLowerCase();
  const realAllowed =
    process.env.NODE_ENV === "production"
      ? process.env.CASE_MANAGER_ALLOW_REAL_RECIPIENTS?.trim().toLowerCase() === "true"
      : process.env.CASE_MANAGER_ALLOW_REAL_RECIPIENTS?.trim().toLowerCase() === "true" &&
        process.env.CASE_MANAGER_TEST_ONLY?.trim().toLowerCase() === "false";
  if (realAllowed) return true;
  if (TEST_ADDRESS.test(addr)) return true;
  const extra = (process.env.CASE_MANAGER_TEST_RECIPIENTS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return extra.includes(addr);
}

export function cronSecretOk(req: Request): boolean {
  const secret = process.env.CASE_MANAGER_CRON_SECRET?.trim();
  if (!secret) return false;
  const header = req.headers.get("authorization") || "";
  return header === "Bearer " + secret;
}
