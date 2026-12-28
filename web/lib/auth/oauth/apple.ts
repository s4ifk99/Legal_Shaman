import "server-only";

import { createRemoteJWKSet, jwtVerify } from "jose";
import { appleOAuthEnv, oauthCallbackUrl } from "@/lib/auth/oauth/config";
import { createAppleClientSecret } from "@/lib/auth/oauth/apple-client-secret";
import type { OAuthProfile } from "@/lib/auth/oauth/types";

const APPLE_AUTH = "https://appleid.apple.com/auth/authorize";
const APPLE_TOKEN = "https://appleid.apple.com/auth/token";
const APPLE_ISSUER = "https://appleid.apple.com";
const appleJwks = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

export function buildAppleAuthorizeUrl(input: { state: string; nonce: string }): string {
  const { clientId } = appleOAuthEnv();
  if (!clientId) throw new Error("Apple OAuth is not configured");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: oauthCallbackUrl("apple"),
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state: input.state,
    nonce: input.nonce,
  });
  return `${APPLE_AUTH}?${params.toString()}`;
}

type AppleTokenResponse = {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
};

/** Apple may post a one-time `user` JSON on first authorization only. */
export function parseAppleUserName(userRaw: string | null | undefined): string | null {
  if (!userRaw) return null;
  try {
    const parsed = JSON.parse(userRaw) as {
      name?: { firstName?: string; lastName?: string };
    };
    const first = parsed.name?.firstName?.trim() || "";
    const last = parsed.name?.lastName?.trim() || "";
    const full = `${first} ${last}`.trim();
    return full || null;
  } catch {
    return null;
  }
}

export async function exchangeAppleCode(input: {
  code: string;
  /** ID token from the form_post body (preferred) or from the token endpoint. */
  idToken?: string | null;
  expectedNonce: string;
  appleUserJson?: string | null;
}): Promise<OAuthProfile> {
  const { clientId } = appleOAuthEnv();
  if (!clientId) throw new Error("Apple OAuth is not configured");

  let idToken = input.idToken?.trim() || "";
  if (!idToken) {
    const clientSecret = await createAppleClientSecret();
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: input.code,
      grant_type: "authorization_code",
      redirect_uri: oauthCallbackUrl("apple"),
    });
    const res = await fetch(APPLE_TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const json = (await res.json()) as AppleTokenResponse;
    if (!res.ok || !json.id_token) {
      throw new Error(json.error_description || json.error || "apple_token_exchange_failed");
    }
    idToken = json.id_token;
  }

  const { payload } = await jwtVerify(idToken, appleJwks, {
    issuer: APPLE_ISSUER,
    audience: clientId,
  });

  const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!tokenNonce || tokenNonce !== input.expectedNonce) {
    throw new Error("apple_nonce_mismatch");
  }

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  // Private Relay and standard emails; Apple only includes email on some responses.
  const emailClaim = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified =
    payload.email_verified === true ||
    payload.email_verified === "true" ||
    // Apple Private Relay addresses are always provider-verified when present.
    (emailClaim.endsWith("@privaterelay.appleid.com") && Boolean(emailClaim));

  if (!sub) throw new Error("apple_profile_incomplete");
  if (!emailClaim) {
    // Subsequent Apple logins omit email; callers must link by providerAccountId.
    // Return a synthetic marker only when we already know the sub; link-or-create
    // resolves existing OAuth rows without needing email again.
    return {
      provider: "apple",
      providerAccountId: sub,
      email: "",
      emailVerified: false,
      name: parseAppleUserName(input.appleUserJson),
    };
  }

  return {
    provider: "apple",
    providerAccountId: sub,
    email: emailClaim,
    emailVerified,
    name: parseAppleUserName(input.appleUserJson),
  };
}
