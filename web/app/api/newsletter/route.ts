import { NextResponse } from "next/server";
import {
  checkRateLimit,
  rateLimitKeyFromRequest,
} from "@/lib/auth/quota-rate-limit";
import {
  isValidNewsletterEmail,
  normalizeNewsletterEmail,
  SUBSTACK_FREE_SUBSCRIBE_URL,
  SUBSTACK_PUBLICATION_URL,
  substackSubscribeUrl,
} from "@/lib/blog/substack";

export const runtime = "nodejs";

type Body = {
  email?: string;
  /** Page the visitor subscribed from (attribution only; not stored). */
  sourceUrl?: string;
};

async function forwardToSubstack(email: string, sourceUrl: string | undefined) {
  const payload = {
    email,
    reactivate_existing: false,
    first_url: sourceUrl || "https://www.legalshaman.com/blog",
    first_referrer: "",
    current_url: sourceUrl || "https://www.legalshaman.com/blog",
    current_referrer: "",
    source: "embed",
  };

  const res = await fetch(SUBSTACK_FREE_SUBSCRIBE_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      origin: SUBSTACK_PUBLICATION_URL,
      referer: `${SUBSTACK_PUBLICATION_URL}/embed`,
    },
    body: JSON.stringify(payload),
    // Substack often challenges datacenter IPs; keep a tight timeout.
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });

  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }

  return { status: res.status, json, text: text.slice(0, 400) };
}

export async function POST(request: Request) {
  const ipKey = rateLimitKeyFromRequest(request, "newsletter");
  const limit = checkRateLimit(ipKey, { windowMs: 60 * 60 * 1000, max: 8 });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many attempts. Please try again later.",
        retryAfterSec: limit.retryAfterSec,
      },
      {
        status: 429,
        headers: limit.retryAfterSec
          ? { "Retry-After": String(limit.retryAfterSec) }
          : undefined,
      },
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const raw = body.email ?? "";
  if (!raw.trim()) {
    return NextResponse.json({ ok: false, error: "Email is required." }, { status: 400 });
  }
  if (!isValidNewsletterEmail(raw)) {
    return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }

  const email = normalizeNewsletterEmail(raw);
  const sourceUrl =
    typeof body.sourceUrl === "string" && body.sourceUrl.startsWith("http")
      ? body.sourceUrl.slice(0, 500)
      : undefined;

  try {
    const result = await forwardToSubstack(email, sourceUrl);
    const confirmed =
      result.status >= 200 &&
      result.status < 300 &&
      Boolean(result.json) &&
      !String(result.text).toLowerCase().includes("<html");

    if (confirmed) {
      console.log(
        JSON.stringify({
          event: "newsletter_substack_ok",
          status: result.status,
          at: new Date().toISOString(),
        }),
      );
      return NextResponse.json({
        ok: true,
        message: "Check your inbox to confirm.",
      });
    }

    console.log(
      JSON.stringify({
        event: "newsletter_substack_blocked",
        status: result.status,
        at: new Date().toISOString(),
      }),
    );

    // Cloudflare / CORS blocks are common from server IPs. Hand the visitor to
    // Substack's subscribe page with the email prefilled (we do not store it).
    return NextResponse.json({
      ok: false,
      code: "substack_handoff",
      fallbackUrl: substackSubscribeUrl(email),
      message: "Continue on Substack to finish signing up, then check your inbox to confirm.",
    });
  } catch (error) {
    console.error("newsletter_substack_error", error instanceof Error ? error.message : error);
    return NextResponse.json({
      ok: false,
      code: "substack_handoff",
      fallbackUrl: substackSubscribeUrl(email),
      message: "Continue on Substack to finish signing up, then check your inbox to confirm.",
    });
  }
}
