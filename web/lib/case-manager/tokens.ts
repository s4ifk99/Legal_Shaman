import { createHmac, timingSafeEqual } from "node:crypto";

/** Signed one-click links in client emails (pause agent, review a draft). */
export type LinkAction = "pause" | "review" | "resume" | "route";
export type LinkPayload = { a: LinkAction; c: string; m?: string; s?: string; exp: number };

function secret(): string {
  const s = process.env.CASE_MANAGER_LINK_SECRET?.trim() || process.env.USER_SESSION_SECRET?.trim();
  if (!s) throw new Error("CASE_MANAGER_LINK_SECRET / USER_SESSION_SECRET not set");
  return s;
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");

export function signLink(payload: Omit<LinkPayload, "exp">, ttlMs = 30 * 24 * 3600 * 1000): string {
  const body = b64(JSON.stringify({ ...payload, exp: Date.now() + ttlMs }));
  const sig = createHmac("sha256", secret()).update(body).digest("base64url");
  return body + "." + sig;
}

export function verifyLink(token: string): LinkPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as LinkPayload;
    if (!p.c || !p.a || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}
