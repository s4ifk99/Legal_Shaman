"use client";

import { useEffect, useState } from "react";
import { resolveApiUrl } from "@/lib/site/api-url";

type ProviderStatus = { google: boolean; apple: boolean };

function AppleLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M16.37 12.68c-.03-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.71-3.18-1.73-1.35-.14-2.64.8-3.32.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.55 2.68-.4 6.64 1.11 8.81.74 1.06 1.61 2.25 2.76 2.21 1.11-.05 1.53-.71 2.87-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.07 2.66-2.14.84-1.22 1.19-2.41 1.21-2.47-.03-.01-2.3-.88-2.33-3.48zM14.4 6.2c.61-.74 1.02-1.77.91-2.8-.88.04-1.94.59-2.57 1.33-.56.65-1.06 1.7-.93 2.7 1 .08 2.02-.5 2.59-1.23z"
      />
    </svg>
  );
}

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.14 3.57-8.64z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.08.72-2.46 1.15-4.06 1.15-3.12 0-5.76-2.11-6.7-4.94H1.3v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.3V6.6H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.4l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.94 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l4 3.1C6.24 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

function Divider() {
  return (
    <div className="relative my-1 py-2">
      <div className="absolute inset-0 flex items-center" aria-hidden="true">
        <div className="w-full border-t border-border" />
      </div>
      <div className="relative flex justify-center text-xs uppercase">
        <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
      </div>
    </div>
  );
}

export function OAuthButtons({
  next = "/",
  className = "",
}: {
  next?: string;
  className?: string;
}) {
  const [status, setStatus] = useState<ProviderStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(resolveApiUrl("/api/auth/oauth/providers"), { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProviderStatus | null) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatus({ google: false, apple: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const showGoogle = Boolean(status?.google);
  const showApple = Boolean(status?.apple);
  if (!status || (!showGoogle && !showApple)) return null;

  const startHref = (provider: "google" | "apple") => {
    const path = `/api/auth/oauth/${provider}/start?next=${encodeURIComponent(next)}`;
    return resolveApiUrl(path);
  };

  return (
    <div className={`space-y-3 ${className}`.trim()} data-testid="oauth-buttons">
      <Divider />
      {showGoogle ? (
        <a
          href={startHref("google")}
          data-testid="oauth-google"
          className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-md border border-[#dadce0] bg-white px-4 text-sm font-medium text-[#3c4043] shadow-sm transition hover:bg-[#f8f9fa] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4285F4]"
        >
          <GoogleLogo className="h-5 w-5 shrink-0" />
          Continue with Google
        </a>
      ) : null}
      {showApple ? (
        <a
          href={startHref("apple")}
          data-testid="oauth-apple"
          className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-md border border-black bg-black px-4 text-sm font-medium text-white transition hover:bg-[#1a1a1a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
        >
          <AppleLogo className="h-5 w-5 shrink-0" />
          Continue with Apple
        </a>
      ) : null}
    </div>
  );
}
