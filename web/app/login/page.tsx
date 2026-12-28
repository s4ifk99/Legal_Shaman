"use client";

import { Suspense, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";

const OAUTH_ERROR_COPY: Record<string, string> = {
  missing_state: "Sign-in expired. Please try again.",
  invalid_state: "Sign-in expired. Please try again.",
  state_mismatch: "Sign-in could not be verified. Please try again.",
  state_expired: "Sign-in expired. Please try again.",
  provider_mismatch: "Sign-in could not be verified. Please try again.",
  not_configured: "That sign-in option is not available yet.",
  unverified_email: "Your provider email is not verified, so we cannot link it safely.",
  email_required: "Apple did not share an email for a new account. Try again and allow email sharing, or use Google / email sign-up.",
  nonce_mismatch: "Sign-in could not be verified. Please try again.",
  missing_code: "Sign-in was cancelled or incomplete. Please try again.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  oauth_failed: "Sign-in failed. Please try again.",
  start_failed: "Could not start sign-in. Please try again.",
};

/**
 * Dedicated /login route so Sign in always has a page destination.
 * Opens the shared auth dialog on the Sign in tab; signed-in users go to Your case.
 */
function LoginPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading, openAuth } = useBookmarks();
  const oauthError = params.get("oauth_error");
  const next = params.get("next") || "/my-case";

  const oauthMessage = useMemo(() => {
    if (!oauthError) return null;
    return OAUTH_ERROR_COPY[oauthError] || OAUTH_ERROR_COPY.oauth_failed;
  }, [oauthError]);

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/my-case");
      return;
    }
    openAuth("login");
  }, [loading, user, openAuth, router, next]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-3 py-10 text-center sm:px-4 sm:py-16">
        <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">Sign in</h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">
          Sign in with Google, Apple, or your email and password to access your case, plan of action,
          and directory shortlist.
        </p>
        {oauthMessage ? (
          <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {oauthMessage}
          </p>
        ) : null}
        {!user ? (
          <div className="mt-8 w-full max-w-sm space-y-4 text-left">
            <OAuthButtons next={next.startsWith("/") && !next.startsWith("//") ? next : "/my-case"} />
            <button
              type="button"
              onClick={() => openAuth("login")}
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 w-full items-center justify-center rounded-md px-6 text-sm font-medium"
            >
              Open sign in
            </button>
          </div>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <LoginPageInner />
    </Suspense>
  );
}
