/** Pluggable inbound email parsers: Resend Inbound (preferred) and Cloudflare Email Worker JSON. */

export type InboundEmail = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  messageId: string | null;
  inReplyTo: string | null;
  providerId: string | null;
  attachments: { filename: string; contentType: string | null }[];
};

export type InboundParser = (payload: unknown) => InboundEmail | null;

const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(list) : typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : [];

function header(headers: unknown, name: string): string | null {
  if (!headers) return null;
  if (Array.isArray(headers)) {
    for (const h of headers) {
      if (h && typeof h === "object" && String((h as Record<string, unknown>).name || "").toLowerCase() === name) {
        return String((h as Record<string, unknown>).value || "") || null;
      }
    }
    return null;
  }
  if (typeof headers === "object") {
    for (const [k, v] of Object.entries(headers as Record<string, unknown>)) if (k.toLowerCase() === name) return String(v);
  }
  return null;
}

function stripHtml(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export const parseResendInbound: InboundParser = (payload) => {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const d = (p.data && typeof p.data === "object" ? p.data : p) as Record<string, unknown>;
  const to = [...list(d.to), ...list(d.received_for), ...list(d.cc)];
  if (!d.from || !to.length) return null;
  const text = typeof d.text === "string" && d.text.trim() ? d.text : typeof d.html === "string" ? stripHtml(d.html) : "";
  return {
    from: String(d.from),
    to,
    subject: String(d.subject || ""),
    text,
    messageId: (typeof d.message_id === "string" && d.message_id) || header(d.headers, "message-id"),
    inReplyTo: header(d.headers, "in-reply-to"),
    providerId: typeof d.email_id === "string" ? d.email_id : null,
    attachments: Array.isArray(d.attachments)
      ? d.attachments.map((a) => {
          const o = (a || {}) as Record<string, unknown>;
          return { filename: String(o.filename || "attachment"), contentType: typeof o.content_type === "string" ? o.content_type : null };
        })
      : [],
  };
};

export const parseCloudflareInbound: InboundParser = (payload) => {
  if (!payload || typeof payload !== "object") return null;
  const d = payload as Record<string, unknown>;
  if (!d.from || !d.to) return null;
  return {
    from: String(d.from),
    to: list(d.to),
    subject: String(d.subject || ""),
    text: typeof d.text === "string" ? d.text : typeof d.html === "string" ? stripHtml(d.html) : "",
    messageId: typeof d.messageId === "string" ? d.messageId : header(d.headers, "message-id"),
    inReplyTo: header(d.headers, "in-reply-to"),
    providerId: null,
    attachments: [],
  };
};

export function parseInbound(payload: unknown): InboundEmail | null {
  return parseResendInbound(payload) || parseCloudflareInbound(payload);
}

export function emailAddressOf(v: string): string {
  return (v.match(/<([^>]+)>/)?.[1] || v).trim().toLowerCase();
}
