import { NextResponse } from "next/server";
import { isOAuthProvider } from "@/lib/auth/oauth/types";
import { isOAuthProviderConfigured } from "@/lib/auth/oauth/config";
import { parseAndVerifyOAuthState } from "@/lib/auth/oauth/state";
import { exchangeGoogleCode } from "@/lib/auth/oauth/google";
import { exchangeAppleCode } from "@/lib/auth/oauth/apple";
import { linkOrCreateOAuthUser } from "@/lib/auth/oauth/link-or-create";
import {
  finishOAuthLogin,
  mapLinkError,
  oauthErrorRedirect,
} from "@/lib/auth/oauth/callback-helpers";
import { authRateLimitKey, checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { authInfrastructureError } from "@/lib/auth/auth-route-errors";

type Ctx = { params: Promise<{ provider: string }> };

async function readCallbackParams(req: Request): Promise<URLSearchParams> {
  if (req.method === "POST") {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      return new URLSearchParams(text);
    }
    try {
      const form = await req.formData();
      const params = new URLSearchParams();
      for (const [key, value] of form.entries()) {
        if (typeof value === "string") params.set(key, value);
      }
      return params;
    } catch {
      return new URLSearchParams();
    }
  }
  return new URL(req.url).searchParams;
}

async function handleCallback(req: Request, ctx: Ctx) {
  try {
    const rate = checkAuthRateLimit(authRateLimitKey(req, "oauth-callback"));
    if (!rate.allowed) {
      return oauthErrorRedirect("rate_limited");
    }

    const { provider: raw } = await ctx.params;
    const provider = raw?.toLowerCase() ?? "";
    if (!isOAuthProvider(provider)) {
      return NextResponse.json({ error: "Unknown OAuth provider" }, { status: 404 });
    }

    if (!isOAuthProviderConfigured(provider)) {
      return oauthErrorRedirect("not_configured");
    }

    const params = await readCallbackParams(req);
    if (params.get("error")) {
      return oauthErrorRedirect(params.get("error") || "provider_denied");
    }

    const state = params.get("state");
    const verified = parseAndVerifyOAuthState(state, provider);
    if (!verified.ok) {
      return oauthErrorRedirect(verified.error);
    }

    const code = params.get("code");
    if (!code) {
      return oauthErrorRedirect("missing_code", verified.payload.next);
    }

    const profile =
      provider === "google"
        ? await exchangeGoogleCode({ code, codeVerifier: verified.payload.codeVerifier })
        : await exchangeAppleCode({
            code,
            idToken: params.get("id_token"),
            expectedNonce: verified.payload.nonce,
            appleUserJson: params.get("user"),
          });

    const linked = await linkOrCreateOAuthUser(profile);
    if (!linked.ok) {
      return oauthErrorRedirect(mapLinkError(linked.error), verified.payload.next);
    }

    return finishOAuthLogin(linked, verified.payload.next);
  } catch (err) {
    const infra = authInfrastructureError(err);
    if (infra) return infra;
    console.error("[oauth/callback]", err);
    const message = err instanceof Error ? err.message : "";
    if (message.includes("nonce")) return oauthErrorRedirect("nonce_mismatch");
    if (message.includes("not configured")) return oauthErrorRedirect("not_configured");
    return oauthErrorRedirect("oauth_failed");
  }
}

export async function GET(req: Request, ctx: Ctx) {
  return handleCallback(req, ctx);
}

/** Apple uses response_mode=form_post. */
export async function POST(req: Request, ctx: Ctx) {
  return handleCallback(req, ctx);
}
