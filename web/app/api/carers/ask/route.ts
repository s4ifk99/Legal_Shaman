import { NextResponse } from "next/server";
import { z } from "zod";
import { chat, llmConfigured } from "@/lib/llm/client";
import {
  checkRateLimit,
  rateLimitKeyFromRequest,
} from "@/lib/auth/quota-rate-limit";
import {
  checkReplySafety,
  checkUserInputSafety,
  getSafeFallbackReply,
} from "@/lib/safety/reply-safety";
import carersResources from "@/data/signposting-carers.json";
import { detectCarersRegion } from "@/lib/signpost/carers-categories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BodySchema = z.object({
  question: z.string().min(2).max(2000),
  location: z.string().max(120).optional(),
  region: z.string().max(40).optional(),
});

const CARERS_ASK_SYSTEM = `You are Legal Shaman's free carers signposting assistant for England and Wales.

Rules:
- Signposting and general legal information only. Never give regulated legal advice or assess merits.
- Reply in the same language as the user's question. Keep UK service names, phone numbers, form codes and statute names unchanged.
- Use ONLY the free services and facts in FREE DOORS below. Do not invent charities, helplines, fees or rates.
- Prefer the local Dorset / BCP door that matches REGION when set.
- Never mention Case Manager, Stripe, paid solicitor matching, firm leads, SIA, partner upsells, or paid plans.
- Keep the answer under 180 words. End with one short line: this is guidance, not legal advice (in the user's language).
- If FREE DOORS do not cover the ask, say so and point to Carers UK or Citizens Advice from the list.

Output plain text only (no JSON, no markdown headings).`;

function freeDoorsBlob(region: string): string {
  const national = JSON.stringify(carersResources.sections, null, 2);
  const local =
    region === "dorset" || region === "ambiguous"
      ? JSON.stringify(carersResources.dorset, null, 2)
      : "";
  const bcp =
    region === "bcp" || region === "ambiguous"
      ? JSON.stringify(carersResources.bcp, null, 2)
      : "";
  return [
    `REGION=${region}`,
    "NATIONAL:",
    national,
    local ? `DORSET:\n${local}` : "",
    bcp ? `BCP:\n${bcp}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Free-only carers Q&A for the public embed.
 * No account required: IP rate limit only (same helper as coherence/search gates).
 * No Case Manager / Stripe / firm-lead paths.
 */
export async function POST(req: Request) {
  const ipLimit = checkRateLimit(rateLimitKeyFromRequest(req, "carers-ask-ip"), {
    windowMs: 60_000,
    max: 12,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "rate_limited", retryAfterSec: ipLimit.retryAfterSec },
      { status: 429, headers: { "retry-after": String(ipLimit.retryAfterSec ?? 60) } },
    );
  }

  const dailyLimit = checkRateLimit(rateLimitKeyFromRequest(req, "carers-ask-day"), {
    windowMs: 24 * 60 * 60 * 1000,
    max: 40,
  });
  if (!dailyLimit.allowed) {
    return NextResponse.json(
      { error: "rate_limited", retryAfterSec: dailyLimit.retryAfterSec },
      { status: 429, headers: { "retry-after": String(dailyLimit.retryAfterSec ?? 3600) } },
    );
  }

  if (!llmConfigured()) {
    return NextResponse.json(
      {
        error: "llm_not_configured",
        message:
          "Carers Q&A needs an LLM API key on the server (LLM_API_KEY or OPENROUTER_API_KEY). No model key is configured in this environment.",
      },
      { status: 503 },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const question = parsed.data.question.trim();
  const safety = checkUserInputSafety(question);
  if (!safety.safe) {
    return NextResponse.json({
      answer: getSafeFallbackReply(safety.flag),
      region: "national",
      languageMode: "user",
    });
  }

  const region = detectCarersRegion({
    region: parsed.data.region,
    location: parsed.data.location,
  });

  try {
    const raw = await chat(
      [
        { role: "system", content: CARERS_ASK_SYSTEM },
        {
          role: "user",
          content: `FREE DOORS:\n${freeDoorsBlob(region)}\n\nUSER QUESTION:\n${question}`,
        },
      ],
      {
        purpose: "legacy_other",
        caller: "api.carers.ask",
        temperature: 0.2,
        maxTokens: 500,
        timeoutMs: 45_000,
      },
    );
    const answer = String(raw || "").trim();
    if (!answer) {
      return NextResponse.json(
        { error: "empty_answer", message: "No answer generated. Try again shortly." },
        { status: 502 },
      );
    }

    const replySafety = await checkReplySafety(answer, { useLlmModeration: false });
    if (!replySafety.safe) {
      return NextResponse.json({
        answer: getSafeFallbackReply(replySafety.flag),
        region,
        languageMode: "user",
      });
    }

    return NextResponse.json({
      answer,
      region,
      languageMode: "user",
      freeOnly: true,
    });
  } catch (err) {
    console.warn("[carers.ask] failed:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json(
      {
        error: "ask_failed",
        message: "Could not answer just now. Try Carers UK on 0808 808 7777, or try again later.",
      },
      { status: 502 },
    );
  }
}
