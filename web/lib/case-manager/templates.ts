/** Outbound and client-facing email templates (plan section 4.5). */

export const NOT_A_LAW_FIRM = "Legal Shaman: we are not a law firm and do not give legal advice.";

export function clientShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "our client";
  const first = parts[0];
  const initial = parts.length > 1 ? " " + parts[parts.length - 1][0].toUpperCase() + "." : "";
  return first + initial;
}

export function caseRef(shortId: string): string {
  return "LS-" + shortId.toUpperCase();
}

function summaryLines(text: string, max = 6): string {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(Headline|Area|Urgency|Note:)/i.test(l) && !/not legal advice/i.test(l));
  return lines.slice(0, max).join("\n") || text.slice(0, 600);
}

export function enquiryEmail(input: {
  shortId: string;
  serviceName: string;
  clientName: string;
  area: string | null;
  town: string | null;
  caseSummaryText: string;
  availability: string | null;
  contactPreference: string;
  clientEmail: string;
}): { subject: string; body: string } {
  const area = input.area || "legal matter";
  const subject =
    "Appointment and cost enquiry: " + area + (input.town ? ", " + input.town : "") + " (ref " + caseRef(input.shortId) + ")";
  const preferred =
    input.contactPreference === "direct"
      ? "the client is happy to be contacted directly at " + input.clientEmail + ", or via this email"
      : "via this email only, please";
  const body = [
    "Hello " + input.serviceName + ",",
    "",
    "I'm writing from Legal Shaman on behalf of my client, " +
      clientShortName(input.clientName) +
      ", who has authorised us to contact you (authority available on request, ref " +
      caseRef(input.shortId) +
      ").",
    "",
    "Summary:",
    summaryLines(input.caseSummaryText),
    "",
    "Location: " + (input.town || "not given") + ". Availability: " + (input.availability || "flexible") + ". Preferred contact: " + preferred + ".",
    "",
    "Could you let us know:",
    "1. whether you can help with this type of matter;",
    "2. your earliest appointment, and how to book;",
    "3. any costs, including whether a free first consultation or legal aid is available;",
    "4. anything the client should bring.",
    "",
    "Please reply to this email; it goes straight to the client's case file.",
    "",
    NOT_A_LAW_FIRM,
  ].join("\n");
  return { subject, body };
}

export function followUpEmail(input: {
  shortId: string;
  serviceName: string;
  originalSubject: string;
  followUpNumber: number;
}): { subject: string; body: string } {
  const subject = input.originalSubject.startsWith("Re:") ? input.originalSubject : "Re: " + input.originalSubject;
  const body = [
    "Hello " + input.serviceName + ",",
    "",
    input.followUpNumber === 1
      ? "I'm just following up on our enquiry below (ref " + caseRef(input.shortId) + "). Could you let us know whether you can help, and if so your earliest appointment and any costs?"
      : "A final polite follow-up on our enquiry (ref " + caseRef(input.shortId) + "). If you aren't able to help, a short reply saying so would be much appreciated.",
    "",
    "Thank you,",
    "Legal Shaman, on behalf of our client",
    "",
    NOT_A_LAW_FIRM,
  ].join("\n");
  return { subject, body };
}

export function agentCopyEmail(input: { serviceName: string; subject: string; body: string; pauseUrl: string; caseUrl: string; heldUntil?: Date | null }): { subject: string; text: string } {
  const held = input.heldUntil
    ? "Your agent will send this to " + input.serviceName + " at " + input.heldUntil.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) + " UK time unless you cancel it."
    : "Your agent sent this to " + input.serviceName + ":";
  return {
    subject: (input.heldUntil ? "Scheduled: " : "Your agent sent this to ") + input.serviceName,
    text: [held, "", "Subject: " + input.subject, "", input.body, "", "Pause my agent: " + input.pauseUrl, "Your case: " + input.caseUrl, "", NOT_A_LAW_FIRM].join("\n"),
  };
}

export function approvalRequestEmail(input: { serviceName: string; subject: string; body: string; reviewUrl: string; reminder?: boolean }): { subject: string; text: string } {
  return {
    subject: (input.reminder ? "Reminder: email waiting for your approval: " : "Please approve an email to ") + input.serviceName,
    text: [
      "We've drafted this email to " + input.serviceName + ". Nothing is sent until you approve it.",
      "",
      "Subject: " + input.subject,
      "",
      input.body,
      "",
      "Approve, edit or reject it here: " + input.reviewUrl,
      "",
      NOT_A_LAW_FIRM,
    ].join("\n"),
  };
}

export function relayEmail(input: {
  serviceName: string;
  summary: string;
  original: string;
  caseUrl: string;
  flagged: boolean;
}): { subject: string; text: string } {
  return {
    subject: input.serviceName + " replied about your case",
    text: [
      input.serviceName + " replied: " + input.summary,
      "",
      input.flagged ? "We've asked a member of our team to check this reply. You can still read it below." : "",
      "To respond, reply to this email or use your case page: " + input.caseUrl,
      "We will never accept an appointment or agree a fee for you; you decide.",
      "",
      "----- Original reply -----",
      input.original,
      "",
      NOT_A_LAW_FIRM,
    ].filter((l, idx, arr) => !(l === "" && arr[idx - 1] === "")).join("\n"),
  };
}

export const SAFEGUARDING_NOTE =
  "If you are in danger, call 999. For emotional support call Samaritans free on 116 123. For domestic abuse support call the National Domestic Abuse Helpline on 0808 2000 247.";
