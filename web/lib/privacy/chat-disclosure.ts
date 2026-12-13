/**
 * Plain-English data disclosure shown at sign-up, in the consent card and on /privacy.
 * Bump CHAT_PRIVACY_VERSION when the wording changes materially.
 */
export const CHAT_PRIVACY_VERSION = "2026-12-12";

export const CHAT_DISCLOSURE = {
  heading: "How we handle your chats",
  stored: "We store your chats and case details on our servers, linked to your account.",
  why: "We keep them to run and improve the service and understand how it's used. We never sell your data.",
  notAdvice: "Legal Shaman gives guidance and signposting, not legal advice.",
  retention: "We keep your chats until you delete them or your account. You can also choose to have them deleted automatically at the end of each week.",
  deletion: "You can delete a single chat, all your history or your whole account at any time in Account settings, or ask us to delete your data.",
  sensitive: "Please avoid sharing sensitive details you don't need to, such as health information, full bank details or other people's personal information.",
} as const;

export const CHAT_DISCLOSURE_LINES: string[] = [
  CHAT_DISCLOSURE.stored,
  CHAT_DISCLOSURE.why,
  CHAT_DISCLOSURE.notAdvice,
  CHAT_DISCLOSURE.retention,
  CHAT_DISCLOSURE.deletion,
  CHAT_DISCLOSURE.sensitive,
];

export const CHAT_CONSENT_LABEL =
  "I understand that my chats and case details are stored as described, and I agree to the privacy policy.";

/** One line shown in place of the composer when signed out. */
export const CHAT_SIGNIN_REASON =
  "Create a free account or sign in to start. Your chat is saved securely so you can come back to it on any device.";
