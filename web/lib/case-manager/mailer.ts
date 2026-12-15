import "server-only";
import { caseManagerSendEnabled, recipientAllowed } from "@/lib/case-manager/config";

export type CaseMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

export type CaseMailResult =
  | { ok: true; id?: string; dryRun?: boolean }
  | { ok: false; error: "send_disabled" | "recipient_blocked" | "email_send_failed" };

/** Test hook: records dry-run sends. */
export const dryRunOutbox: CaseMail[] = [];

/**
 * The ONLY path Case Manager email leaves through.
 * - CASE_MANAGER_SEND_ENABLED must be "true", otherwise nothing is sent (dry run).
 * - Outside production (and unless explicitly allowed) only test addresses are accepted.
 */
export async function sendCaseMail(mail: CaseMail): Promise<CaseMailResult> {
  if (!recipientAllowed(mail.to)) {
    console.warn("[case-manager] blocked email to non-test recipient");
    return { ok: false, error: "recipient_blocked" };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!caseManagerSendEnabled() || !apiKey) {
    dryRunOutbox.push(mail);
    console.log("[case-manager] dry run (sending disabled):", mail.subject, "->", mail.to);
    return { ok: true, dryRun: true };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: mail.from,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        reply_to: mail.replyTo,
        headers: mail.headers,
      }),
    });
    if (!res.ok) return { ok: false, error: "email_send_failed" };
    const data = (await res.json()) as { id?: string };
    return { ok: true, id: data.id };
  } catch {
    return { ok: false, error: "email_send_failed" };
  }
}
