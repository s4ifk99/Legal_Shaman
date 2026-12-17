/** Case Manager configuration. Safe to import from tests (no server-only). */

export const CASE_MANAGER_PLAN = "case_manager_949";
export const CASE_MANAGER_PRICE_LABEL = "£9.49/month";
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

/**
 * Domain used in From/Reply-To local-parts.
 * Default is the Workspace alias host (cases@legalshaman.com → plus-address routing).
 * Override with CASE_MANAGER_EMAIL_DOMAIN for legacy cases.legalshaman.com during cutover.
 */
export function caseManagerDomain(): string {
  return process.env.CASE_MANAGER_EMAIL_DOMAIN?.trim() || "legalshaman.com";
}

/** Local-part mailbox for plus-addressing (cases+…@domain). */
export function caseManagerMailbox(): string {
  return process.env.CASE_MANAGER_EMAIL_MAILBOX?.trim() || "cases";
}

/** Case ref token used in plus-addresses: LS-<SHORTID> lowercased without punctuation → ls<shortid>. */
export function caseRefToken(shortId: string): string {
  return ("LS-" + shortId).replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

export function serviceKeyOfId(serviceId: string): string {
  return serviceId.toLowerCase().replace(/^c/, "");
}

/**
 * Case inbox: cases+<caseRef>@legalshaman.com
 * Example: cases+lsabc123def4@legalshaman.com
 */
export function inboxAddressFor(shortId: string): string {
  return caseManagerMailbox() + "+" + caseRefToken(shortId) + "@" + caseManagerDomain();
}

/**
 * Per-service reply address: cases+<caseRef>-<serviceKey>@legalshaman.com
 * Keeps reply threading when the client replies to a relay.
 */
export function serviceReplyAddress(shortId: string, serviceId: string): string {
  return (
    caseManagerMailbox() +
    "+" +
    caseRefToken(shortId) +
    "-" +
    serviceKeyOfId(serviceId) +
    "@" +
    caseManagerDomain()
  );
}

function extractAngleAddress(address: string): string {
  return (address.match(/<([^>]+)>/)?.[1] || address).trim();
}

/**
 * Parse plus-address or legacy case-<shortId>[.<serviceKey>]@domain recipients.
 * Returns shortId (lowercase hex) and optional serviceKey.
 */
export function parseCaseAddress(address: string): { shortId: string; serviceKey: string | null } | null {
  const addr = extractAngleAddress(address);
  const domain = caseManagerDomain().replace(/\./g, "\\.");
  const mailbox = caseManagerMailbox().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Plus-address: cases+ls<shortId>[-<serviceKey>]@domain  OR  cases+LS-<SHORTID>…
  const plus = new RegExp(
    "^" + mailbox + "\\+(?:ls-?)([a-z0-9]{6,16})(?:-([a-z0-9]{6,40}))?@" + domain + "$",
    "i",
  );
  const pm = addr.match(plus);
  if (pm) {
    return { shortId: pm[1]!.toLowerCase(), serviceKey: pm[2] ? pm[2].toLowerCase() : null };
  }

  // Legacy: case-<shortId>[.<serviceKey>]@domain (any historical domain in the string).
  const legacy = /case-([a-z0-9]{6,16})(?:\.([a-z0-9]{6,40}))?@/i.exec(addr);
  if (legacy) {
    return { shortId: legacy[1]!.toLowerCase(), serviceKey: legacy[2] ? legacy[2].toLowerCase() : null };
  }
  return null;
}

export function shortIdFromAddress(address: string): string | null {
  return parseCaseAddress(address)?.shortId ?? null;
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
