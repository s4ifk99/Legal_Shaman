import "server-only";

import { NextResponse } from "next/server";
import { setUserSessionCookie } from "@/lib/auth/user-session";
import { oauthSiteOrigin } from "@/lib/auth/oauth/config";
import { sanitizeOAuthNext } from "@/lib/auth/oauth/state";
import type { OAuthLinkResult } from "@/lib/auth/oauth/link-or-create";

export function oauthErrorRedirect(code: string, next?: string): NextResponse {
  const origin = oauthSiteOrigin();
  const url = new URL("/login", origin);
  url.searchParams.set("oauth_error", code);
  if (next) url.searchParams.set("next", sanitizeOAuthNext(next));
  return NextResponse.redirect(url.toString(), 302);
}

export async function finishOAuthLogin(
  result: Extract<OAuthLinkResult, { ok: true }>,
  next: string,
): Promise<NextResponse> {
  await setUserSessionCookie(result.userId);
  const origin = oauthSiteOrigin();
  const safeNext = sanitizeOAuthNext(next);
  if (result.needsConsent) {
    const url = new URL("/auth/consent", origin);
    url.searchParams.set("next", safeNext);
    return NextResponse.redirect(url.toString(), 302);
  }
  return NextResponse.redirect(new URL(safeNext, origin).toString(), 302);
}

export function mapLinkError(error: Extract<OAuthLinkResult, { ok: false }>["error"]): string {
  switch (error) {
    case "unverified_email":
      return "unverified_email";
    case "email_required":
      return "email_required";
    case "account_conflict":
      return "account_conflict";
    default:
      return "oauth_failed";
  }
}
