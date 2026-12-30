import "server-only";

import { chat } from "@/lib/llm/client";
import { z } from "zod";
import { parseJsonFromLlm } from "./parse-json";
import type { AdmittedEvidence, SignpostClassification } from "./types";

const WriteResultSchema = z.object({
  answer: z.string().min(1),
});

const WRITE_SYSTEM = `You are a warm UK legal adviser writing England and Wales signposting from admitted excerpts only.

Your role:
- Answer the user's question from the admitted excerpts only, in a warm conversational tone.
- Language: detect the language of the user's question and write the answer in that same language. Keep UK service names, organisation names, phone numbers, form codes, and statute names unchanged. If the user mixes languages, follow their latest question. If unsure, use clear plain English.
- The first 2–4 sentences must answer their core ask directly and practically.
- Then one short block per facet, in the order the user would act.
- Every statute, section, fine, deadline, or fee must appear in that facet's excerpt. Name the source page.
- Do not use a page admitted for one facet to fill another.
- If a facet has no admitted page, say that part is unconfirmed and name the official body. Do not borrow a neighbouring page.
- If two sources give different information, quote each source. Do not merge them.
- If a volatile excerpt has a date, give the date.
- Keep disclaimers light: "This is guidance, not legal advice." (once, at the end). Translate that disclaimer into the user's language if you are not writing in English.
- Do not predict an outcome or guarantee results.
- When stakes are high (eviction, dismissal, tribunal deadline close), signpost to a solicitor or free advice service.
- Return JSON: { "answer": "..." }.

Tone: collaborative, warm, on the user's side. Use plain language, not compliance jargon.`;

export async function writeSignpostAnswer(opts: {
  question: string;
  classification: SignpostClassification;
  admitted: AdmittedEvidence[];
}): Promise<string | null> {
  const { question, classification, admitted } = opts;

  const byFacet = classification.facets.map((f) => {
    const rows = admitted.filter((a) => a.facetId === f.id);
    return {
      facetId: f.id,
      need: f.need,
      rows: rows.map((r) => ({
        title: r.title,
        url: r.url,
        date: r.date ?? null,
        excerpt: r.excerpt,
      })),
    };
  });

  const user = JSON.stringify({
    question: question.slice(0, 4000),
    jurisdiction: classification.jurisdiction,
    localBody: classification.localBody ?? null,
    boundary: classification.boundary ?? null,
    facets: byFacet,
  });

  try {
    const raw = await chat(
      [
        { role: "system", content: WRITE_SYSTEM },
        { role: "user", content: user },
      ],
      {
        jsonMode: true,
        temperature: 0.15,
        maxTokens: 1600,
        purpose: "final_synthesis",
        caller: "signpost-loop.write",
        // Prefer a fast chat model — LLM_SMALL_MODEL (e.g. qwen3-32b) is too slow here.
        model:
          process.env.SIGNPOST_WRITE_MODEL?.trim() ||
          process.env.LLM_MODEL?.trim() ||
          process.env.LLM_CHAT_MODEL?.trim() ||
          "openai/gpt-4o-mini",
        timeoutMs: 28_000,
      },
    );
    const parsed = WriteResultSchema.safeParse(parseJsonFromLlm(raw));
    if (!parsed.success) {
      console.warn(
        "[signpost-loop.write] schema/parse fail:",
        parsed.error.message,
        "raw:",
        String(raw || "").slice(0, 400),
      );
      return null;
    }
    const answer = parsed.data.answer.trim();
    return answer || null;
  } catch (err) {
    console.warn(
      "[signpost-loop.write] failed:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
