"use client";

import { useState } from "react";

type ShareButtonProps = {
  title: string;
  url: string;
  className?: string;
};

export function ShareButton({ title, url, className = "" }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);

  async function onShare() {
    const absolute =
      url.startsWith("http") ? url : `${window.location.origin}${url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url: absolute });
        return;
      }
    } catch {
      // Fall through to clipboard if share is cancelled or unavailable.
    }
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures silently.
    }
  }

  return (
    <button
      type="button"
      onClick={onShare}
      className={className}
      aria-label={copied ? "Link copied" : `Share ${title}`}
    >
      {copied ? "Copied" : "Share"}
    </button>
  );
}
