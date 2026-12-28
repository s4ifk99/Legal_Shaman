import { NextResponse } from "next/server";
import { isOAuthProvider } from "@/lib/auth/oauth/types";
import { isOAuthProviderConfigured, oauthSiteOrigin } from "@/lib/auth/oauth/config";
import { createOAuthState } from "@/lib/auth/oauth/state";
import { buildGoogleAuthorizeUrl } from "@/lib/auth/oauth/google";
import { buildAppleAuthorizeUrl } from "@/lib/auth/oauth/apple";
import { authRateLimitKey, checkAuthRateLimit } from "@/lib/auth/rate-limit";

type Ctx = { params: Promise<{ provider: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const rate = checkAuthRateLimit(authRateLimitKey(req, "oauth-start"));
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "retry-after": String(rate.retryAfterSec ?? 60) } },
    );
  }

  const { provider: raw } = await ctx.params;
  const provider = raw?.toLowerCase() ?? "";
  if (!isOAuthProvider(provider)) {
    return NextResponse.json({ error: "Unknown OAuth provider" }, { status: 404 });
  }

  if (!isOAuthProviderConfigured(provider)) {
    return NextResponse.json(
      { error: `${provider} sign-in is not configured` },
      { status: 503 },
    );
  }

  const url = new URL(req.url);
  const { state, payload } = createOAuthState({
    provider,
    next: url.searchParams.get("next"),
  });

  try {
    const authorizeUrl =
      provider === "google"
        ? await buildGoogleAuthorizeUrl({
            state,
            nonce: payload.nonce,
            codeVerifier: payload.codeVerifier,
          })
        : buildAppleAuthorizeUrl({ state, nonce: payload.nonce });

    return NextResponse.redirect(authorizeUrl, 302);
  } catch (err) {
    console.error("[oauth/start]", provider, err);
    const fail = new URL("/login", oauthSiteOrigin());
    fail.searchParams.set("oauth_error", "start_failed");
    return NextResponse.redirect(fail.toString(), 302);
  }
}
