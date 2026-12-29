"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type Status = "idle" | "loading" | "success" | "handoff" | "error";

type NewsletterSignupProps = {
  /** sidebar = compact rail; footer = full-width end of post */
  variant?: "sidebar" | "footer";
};

export function NewsletterSignup({ variant = "sidebar" }: NewsletterSignupProps) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("loading");
    setMessage("");

    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          email,
          sourceUrl: typeof window !== "undefined" ? window.location.href : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        code?: string;
        fallbackUrl?: string;
      };

      if (data.ok) {
        setStatus("success");
        setMessage(data.message || "Check your inbox to confirm.");
        setEmail("");
        return;
      }

      if (data.code === "substack_handoff" && data.fallbackUrl) {
        window.open(data.fallbackUrl, "_blank", "noopener,noreferrer");
        setStatus("handoff");
        setMessage(
          data.message ||
            "Continue on Substack to finish signing up, then check your inbox to confirm.",
        );
        return;
      }

      setStatus("error");
      setMessage(data.error || data.message || "Something went wrong. Please try again.");
    } catch {
      setStatus("error");
      setMessage("Something went wrong. Please try again.");
    }
  }

  return (
    <section
      className={`bp-newsletter${variant === "footer" ? " bp-newsletter-footer" : ""}`}
      aria-labelledby={`bp-newsletter-label-${variant}`}
    >
      <h2 id={`bp-newsletter-label-${variant}`} className="bp-section-label">
        The Legal Shaman newsletter
      </h2>
      <p className="bp-deck mt-2">
        Free signposting notes and who helps guides, delivered by Substack.
      </p>

      {status === "success" || status === "handoff" ? (
        <p className="bp-newsletter-status mt-3" role="status">
          {message}
        </p>
      ) : (
        <form className="bp-newsletter-form mt-3" onSubmit={onSubmit} noValidate>
          <label className="bp-newsletter-field">
            <span className="sr-only">Email address</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Your email"
              disabled={status === "loading"}
            />
            <button type="submit" disabled={status === "loading"}>
              {status === "loading" ? "…" : "Subscribe"}
            </button>
          </label>
          {status === "error" && message ? (
            <p className="bp-newsletter-error mt-2" role="alert">
              {message}
            </p>
          ) : null}
        </form>
      )}

      <p className="bp-meta mt-2">
        Your email goes to Substack. We do not store it.{" "}
        <Link href="/privacy">Privacy</Link>
        {" · "}
        <a
          href="https://legalshaman.substack.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open newsletter
        </a>
      </p>
    </section>
  );
}
