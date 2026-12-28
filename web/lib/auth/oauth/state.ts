import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { OAuthProvider, OAuthStatePayload } from "@/lib/auth/oauth/types";
import { isOAuthProvider } from "@/lib/auth/oauth/types";

const STATE_TTL_MS = 10 * 60 * 1000;

function oauthStateSecret(): string {
  const secret =
    process.env.OAUTH_STATE_SECRET?.trim() ||
    process.env.USER_SESSION_SECRET?.trim() ||
    process.env.SEARCH_EVENT_SALT?.trim() ||
    (process.env.NODE_ENV === "production" ? "" : "dev-oauth-state-secret");
  if (!secret) {
    throw new Error("OAUTH_STATE_SECRET (or USER_SESSION_SECRET) is not configured.");
  }
  return secret;
}

function b64url(buf: Buffer | string): string {
  const b = typeof buf === "string" ? Buffer.from(buf, "utf8") : buf;
  return b.toString("base64url");
}

function sign(payloadB64: string): string {
  return createHmac("sha256", oauthStateSecret()).update(payloadB64).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** Relative path only; blocks open redirects. */
export function sanitizeOAuthNext(raw: string | null | undefined): string {
  if (!raw) return "/";
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (value.includes("://")) return "/";
  return value.slice(0, 512) || "/";
}

export function createPkceVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export async function pkceChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return Buffer.from(digest).toString("base64url");
}

export function createOAuthNonce(): string {
  return randomBytes(24).toString("base64url");
}

export function createOAuthState(input: {
  provider: OAuthProvider;
  next?: string | null;
}): { state: string; payload: OAuthStatePayload } {
  const payload: OAuthStatePayload = {
    provider: input.provider,
    nonce: createOAuthNonce(),
    codeVerifier: createPkceVerifier(),
    next: sanitizeOAuthNext(input.next),
    exp: Date.now() + STATE_TTL_MS,
  };
  const payloadB64 = b64url(JSON.stringify(payload));
  const state = `${payloadB64}.${sign(payloadB64)}`;
  return { state, payload };
}

export function parseAndVerifyOAuthState(
  state: string | null | undefined,
  expectedProvider: OAuthProvider,
): { ok: true; payload: OAuthStatePayload } | { ok: false; error: string } {
  if (!state || typeof state !== "string") {
    return { ok: false, error: "missing_state" };
  }
  const dot = state.lastIndexOf(".");
  if (dot <= 0) return { ok: false, error: "invalid_state" };
  const payloadB64 = state.slice(0, dot);
  const mac = state.slice(dot + 1);
  if (!payloadB64 || !mac) return { ok: false, error: "invalid_state" };

  let expectedMac: string;
  try {
    expectedMac = sign(payloadB64);
  } catch {
    return { ok: false, error: "state_secret_missing" };
  }
  if (!safeEqual(mac, expectedMac)) {
    return { ok: false, error: "state_mismatch" };
  }

  let payload: OAuthStatePayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as OAuthStatePayload;
  } catch {
    return { ok: false, error: "invalid_state_payload" };
  }

  if (!isOAuthProvider(payload.provider) || payload.provider !== expectedProvider) {
    return { ok: false, error: "provider_mismatch" };
  }
  if (!payload.nonce || !payload.codeVerifier || typeof payload.exp !== "number") {
    return { ok: false, error: "invalid_state_payload" };
  }
  if (Date.now() > payload.exp) {
    return { ok: false, error: "state_expired" };
  }
  payload.next = sanitizeOAuthNext(payload.next);
  return { ok: true, payload };
}
