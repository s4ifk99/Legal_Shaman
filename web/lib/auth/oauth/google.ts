import "server-only";

import { createRemoteJWKSet, jwtVerify } from "jose";
import { googleOAuthEnv, oauthCallbackUrl } from "@/lib/auth/oauth/config";
import { pkceChallengeS256 } from "@/lib/auth/oauth/state";
import type { OAuthProfile } from "@/lib/auth/oauth/types";

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const googleJwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function buildGoogleAuthorizeUrl(input: {
  state: string;
  nonce: string;
  codeVerifier: string;
}): Promise<string> {
  const { clientId } = googleOAuthEnv();
  if (!clientId) throw new Error("Google OAuth is not configured");
  const challenge = await pkceChallengeS256(input.codeVerifier);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: oauthCallbackUrl("google"),
    response_type: "code",
    scope: "openid email profile",
    state: input.state,
    nonce: input.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH}?${params.toString()}`;
}

type GoogleTokenResponse = {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
};

export async function exchangeGoogleCode(input: {
  code: string;
  codeVerifier: string;
}): Promise<OAuthProfile> {
  const { clientId, clientSecret } = googleOAuthEnv();
  if (!clientId || !clientSecret) throw new Error("Google OAuth is not configured");

  const body = new URLSearchParams({
    code: input.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: oauthCallbackUrl("google"),
    grant_type: "authorization_code",
    code_verifier: input.codeVerifier,
  });

  const res = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json()) as GoogleTokenResponse;
  if (!res.ok || !json.id_token) {
    throw new Error(json.error_description || json.error || "google_token_exchange_failed");
  }

  const { payload } = await jwtVerify(json.id_token, googleJwks, {
    issuer: GOOGLE_ISSUERS,
    audience: clientId,
  });

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  const name =
    (typeof payload.name === "string" && payload.name.trim()) ||
    [payload.given_name, payload.family_name].filter((v) => typeof v === "string").join(" ").trim() ||
    null;

  if (!sub || !email) {
    throw new Error("google_profile_incomplete");
  }

  return {
    provider: "google",
    providerAccountId: sub,
    email,
    emailVerified,
    name,
  };
}
