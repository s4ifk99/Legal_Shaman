import "server-only";

import { chat, llmConfigured } from "@/lib/llm/client";
import {
  checkNoMeritsLanguage,
  checkReplySafety,
  checkUserInputSafety,
  getSafeFallbackReply,
  sanitiseMeritsLanguage,
  userHasSelfHarmSignals,
  withSamaritansIfNeeded,
} from "@/lib/safety/reply-safety";

export const CARERS_ASK_SYSTEM = `You are Legal Shaman's free carers signposting helper for unpaid carers in the UK (England and Wales focus).

Rules:
- Signposting and general legal information only. Never give regulated legal advice or assess merits ("strong case", "you will win").
- Detect the language of the user's message and reply in that same language.
- Keep UK service names, organisation names, phone numbers, form codes, and statute names unchanged (for example Carers UK, Citizens Advice, Help & Care, Carer's Allowance, Care Act 2014).
- Prefer free doors first: local carer services, Carers UK, Citizens Advice, Age UK, Acas, LGSCO, GOV.UK, NHS.
- For Dorset Council area carers, mention Help & Care Dorset Carer Service (0303 303 0153, carers@helpandcare.org.uk) when location fits.
- For BCP (Bournemouth, Christchurch, Poole), mention BCP Carer Support (01202 128 787) when location fits.
- Keep the reply to 80 words or fewer of plain text (no markdown, no bullet lists in the reply body).
- End with one short line that this is guidance, not legal advice.
- Output JSON only:
{
  "reply": "warm acknowledgement + practical free-door next step (<=80 words)",
  "language": "ISO-ish label for the reply language, e.g. pl, ar, en"
}`;

export type CarersAskResult =
  | { ok: true; reply: string; language: string }
  | { ok: false; error: string; status: number };

export function carersAskAvailable(): boolean {
  return llmConfigured();
}

export async function answerCarersQuestion(message: string): Promise<CarersAskResult> {
  const trimmed = message.trim().slice(0, 2000);
  if (trimmed.length < 3) {
    return { ok: false, error: "Please write a short question about caring.", status: 400 };
  }
  if (!llmConfigured()) {
    return {
      ok: false,
      error:
        "The carers question box needs a language model key on the server. Meanwhile call Carers UK on 0808 808 7777, or sign in to Ask the Shaman.",
      status: 503,
    };
  }

  const inputSafety = checkUserInputSafety(trimmed);
  if (!inputSafety.safe) {
    return {
      ok: false,
      error: getSafeFallbackReply(inputSafety.flag, userHasSelfHarmSignals(trimmed)),
      status: 400,
    };
  }

  try {
    const raw = await chat(
      [
        { role: "system", content: CARERS_ASK_SYSTEM },
        { role: "user", content: trimmed },
      ],
      {
        purpose: "legacy_ask",
        caller: "carers.ask",
        jsonMode: true,
        temperature: 0.2,
        maxTokens: 220,
      },
    );
    const parsed = JSON.parse(raw) as { reply?: string; language?: string };
    let reply = String(parsed.reply || "").trim();
    if (!reply) {
      return { ok: false, error: "Could not form a reply. Try again in a moment.", status: 502 };
    }

    reply = sanitiseMeritsLanguage(reply);
    const replySafety = await checkReplySafety(reply);
    if (!replySafety.safe) {
      return {
        ok: false,
        error: getSafeFallbackReply(replySafety.flag, userHasSelfHarmSignals(trimmed)),
        status: 400,
      };
    }
    if (!checkNoMeritsLanguage(reply).safe) {
      reply = sanitiseMeritsLanguage(reply);
    }
    reply = withSamaritansIfNeeded(reply, trimmed);

    return {
      ok: true,
      reply,
      language: String(parsed.language || "unknown").slice(0, 16),
    };
  } catch (err) {
    console.error("[carers/ask]", err);
    return {
      ok: false,
      error:
        "I'm having trouble connecting right now. Try Carers UK on 0808 808 7777, or Ask the Shaman when you can sign in.",
      status: 503,
    };
  }
}
