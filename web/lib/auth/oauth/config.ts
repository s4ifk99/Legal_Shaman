import "server-only";

import type { OAuthProvider } from "@/lib/auth/oauth/types";

function trim(value: string | undefined): string {
  return value?.trim() || "";
}

/** UI preview flag: show both buttons without requiring live credentials. Start/callback still fail closed. */
export function oauthPreviewButtonsEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_OAUTH_PREVIEW === "1" ||
    process.env.OAUTH_PREVIEW_BUTTONS === "1"
  );
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(trim(process.env.GOOGLE_CLIENT_ID) && trim(process.env.GOOGLE_CLIENT_SECRET));
}

export function isAppleOAuthConfigured(): boolean {
  return Boolean(
    trim(process.env.APPLE_CLIENT_ID) &&
      trim(process.env.APPLE_TEAM_ID) &&
      trim(process.env.APPLE_KEY_ID) &&
      trim(process.env.APPLE_PRIVATE_KEY),
  );
}

export function isOAuthProviderConfigured(provider: OAuthProvider): boolean {
  return provider === "google" ? isGoogleOAuthConfigured() : isAppleOAuthConfigured();
}

export function oauthProviderStatus(): { google: boolean; apple: boolean } {
  if (oauthPreviewButtonsEnabled()) {
    return { google: true, apple: true };
  }
  return {
    google: isGoogleOAuthConfigured(),
    apple: isAppleOAuthConfigured(),
  };
}

export function googleOAuthEnv() {
  return {
    clientId: trim(process.env.GOOGLE_CLIENT_ID),
    clientSecret: trim(process.env.GOOGLE_CLIENT_SECRET),
  };
}

export function appleOAuthEnv() {
  return {
    clientId: trim(process.env.APPLE_CLIENT_ID),
    teamId: trim(process.env.APPLE_TEAM_ID),
    keyId: trim(process.env.APPLE_KEY_ID),
    privateKey: normalizeApplePrivateKey(trim(process.env.APPLE_PRIVATE_KEY)),
  };
}

/** Accept PEM with literal \\n from env dashboards. */
export function normalizeApplePrivateKey(raw: string): string {
  if (!raw) return "";
  const withNewlines = raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
  if (withNewlines.includes("BEGIN")) return withNewlines.trim();
  // Bare base64 body → wrap as PKCS8 PEM.
  const body = withNewlines.replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [body];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----`;
}

export function oauthSiteOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ||
    (process.env.NODE_ENV === "production" ? "https://www.legalshaman.com" : "http://localhost:3000")
  );
}

export function oauthCallbackUrl(provider: OAuthProvider): string {
  return `${oauthSiteOrigin()}/api/auth/oauth/${provider}/callback`;
}

export function oauthStartUrl(provider: OAuthProvider, next?: string): string {
  const base = `/api/auth/oauth/${provider}/start`;
  if (!next) return base;
  return `${base}?next=${encodeURIComponent(next)}`;
}
