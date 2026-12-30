import { NextResponse } from "next/server";
import { authRateLimitKey, checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { answerCarersQuestion, carersAskAvailable } from "@/lib/carers/ask";

export const runtime = "nodejs";

/**
 * Free-only carers embed question box.
 * No account required. IP rate limited. No paid upsells in the prompt or response shape.
 */
export async function POST(req: Request) {
  const limit = checkAuthRateLimit(authRateLimitKey(req, "carers-ask"));
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many questions from this network. Try again shortly." },
      {
        status: 429,
        headers: limit.retryAfterSec
          ? { "retry-after": String(limit.retryAfterSec) }
          : undefined,
      },
    );
  }

  let body: { message?: string } = {};
  try {
    body = (await req.json()) as { message?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!carersAskAvailable()) {
    return NextResponse.json(
      {
        error:
          "Question box unavailable: no language model is configured on this server. Call Carers UK on 0808 808 7777, or sign in at /ask-the-shaman.",
        available: false,
      },
      { status: 503 },
    );
  }

  const result = await answerCarersQuestion(String(body.message || ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error, available: true }, { status: result.status });
  }
  return NextResponse.json({
    reply: result.reply,
    language: result.language,
    available: true,
  });
}

export async function GET() {
  return NextResponse.json({ available: carersAskAvailable() });
}
