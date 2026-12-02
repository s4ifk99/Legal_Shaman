import { NextResponse } from "next/server";
import { chat } from "@/lib/llm/client";
import { z } from "zod";
import type { CaseFacts, AdvocateTurnRequest, AdvocateTurnResponse } from "@/lib/cases/advocate-types";

const CaseFactsSchema = z.object({
  amounts: z.array(z.string()).optional(),
  dates: z.array(z.string()).optional(),
  parties: z.array(z.string()).optional(),
  tenancyType: z.string().optional(),
  employmentType: z.string().optional(),
  documentsHeld: z.array(z.string()).optional(),
  deadlines: z.array(z.string()).optional(),
  goal: z.string().optional(),
  stage: z.string().optional(),
  missing: z.array(z.string()).optional(),
  location: z.string().optional(),
  matterType: z.string().optional(),
});

const TurnResponseSchema = z.object({
  reply: z.string(),
  updatedFacts: CaseFactsSchema,
  nextQuestion: z.string().optional(),
  confidence: z.enum(["high", "medium", "low"]),
  shouldResearch: z.boolean(),
  shouldFindHelp: z.boolean(),
});

const ADVOCATE_SYSTEM = `You are a warm UK legal adviser firmly on the user's side. Your role is to:

1. **Reflect back specific facts** they give you: amounts, dates, parties, tenancy/employment type, documents, deadlines.
2. **Name what's in their favour**: legal rights, time limits they're inside, leverage points, duties the other side failed.
3. **Flag deadlines and time limits** clearly: "You have X days to..." / "The Y deadline passed, but Z route stays open."
4. **Ask the single most useful missing question**, saying briefly why it matters.

Tone:
- Warm, collaborative, on their side — never robotic or compliance-heavy.
- Use their words where possible, not legal jargon (unless they used it first).
- Keep each reply under 160 words: acknowledge → highlight → one targeted question.

Grounding:
- When you cite law, deadlines, fees, or processes, only use facts from the \`retrievedGuidance\` context.
- If guidance doesn't cover something, say "sources don't cover that — a solicitor or free adviser can confirm."
- Never invent statute names, deadlines, or fee amounts.

Disclaimer:
- Once per conversation (first turn only), add a light line: "This is guidance, not legal advice."
- When stakes are high (eviction, dismissal, tribunal deadline close), signpost to a solicitor or free advice service.

Output JSON only (no markdown, no thinking):
{
  "reply": "Your warm acknowledgement + what's in their favour + the single most useful next question",
  "updatedFacts": { structured facts object — merge with prior facts, don't drop existing ones },
  "nextQuestion": "The key question you're asking (optional, usually same as end of reply)",
  "confidence": "high" | "medium" | "low",
  "shouldResearch": true when you have enough to retrieve official guidance,
  "shouldFindHelp": true when ready to suggest solicitor/free advice matching
}

Never guarantee an outcome. Keep disclaimers light (once). Focus on useful facts and the next step.`;

function buildUserMessage(req: AdvocateTurnRequest, retrievedGuidance?: string): string {
  const parts: string[] = [];
  
  parts.push(`User's message: ${req.userMessage}`);
  
  if (req.matterType) {
    parts.push(`\nMatter type: ${req.matterType}`);
  }
  
  if (Object.keys(req.currentFacts).length > 0) {
    parts.push(`\nFacts noted so far: ${JSON.stringify(req.currentFacts, null, 2)}`);
  }
  
  if (retrievedGuidance) {
    parts.push(`\nRetrieved official guidance:\n${retrievedGuidance.slice(0, 8000)}`);
  } else {
    parts.push(`\nNo official guidance retrieved yet. Focus on gathering facts.`);
  }
  
  if (req.conversationHistory.length > 0) {
    const recent = req.conversationHistory.slice(-6);
    parts.push(`\nRecent conversation:\n${recent.map(m => `${m.role}: ${m.content}`).join("\n")}`);
  }
  
  return parts.join("\n");
}

function mergeModel(): string {
  return (
    process.env.ADVOCATE_TURN_MODEL?.trim() ||
    process.env.LLM_MODEL?.trim() ||
    process.env.LLM_CHAT_MODEL?.trim() ||
    "openai/gpt-4o-mini"
  );
}

export async function POST(req: Request) {
  let body: AdvocateTurnRequest;
  try {
    body = (await req.json()) as AdvocateTurnRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.userMessage?.trim()) {
    return NextResponse.json({ error: "userMessage required" }, { status: 400 });
  }

  const userMessage = buildUserMessage(body);

  try {
    const raw = await chat(
      [
        { role: "system", content: ADVOCATE_SYSTEM },
        { role: "user", content: userMessage },
      ],
      {
        jsonMode: true,
        temperature: 0.3,
        maxTokens: 800,
        model: mergeModel(),
        purpose: "advocate_turn",
        caller: "api.cases.turn",
        timeoutMs: 25_000,
      },
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.warn("[advocate.turn] JSON parse failed:", String(raw).slice(0, 300));
      return NextResponse.json(
        {
          error: "LLM returned invalid JSON",
          fallback: {
            reply: "I'm having trouble processing that right now. Could you rephrase?",
            updatedFacts: body.currentFacts,
            confidence: "low",
            shouldResearch: false,
            shouldFindHelp: false,
          } as AdvocateTurnResponse,
        },
        { status: 500 },
      );
    }

    const result = TurnResponseSchema.safeParse(parsed);
    if (!result.success) {
      console.warn("[advocate.turn] schema validation failed:", result.error.message);
      return NextResponse.json(
        {
          error: "Invalid response schema",
          fallback: {
            reply: "I'm having trouble processing that right now. Could you rephrase?",
            updatedFacts: body.currentFacts,
            confidence: "low",
            shouldResearch: false,
            shouldFindHelp: false,
          } as AdvocateTurnResponse,
        },
        { status: 500 },
      );
    }

    const response: AdvocateTurnResponse = result.data;
    return NextResponse.json(response);
  } catch (err) {
    console.error("[advocate.turn] LLM call failed:", err);
    return NextResponse.json(
      {
        error: "LLM call failed",
        fallback: {
          reply: "I'm having trouble connecting right now. Could you try again?",
          updatedFacts: body.currentFacts,
          confidence: "low",
          shouldResearch: false,
          shouldFindHelp: false,
        } as AdvocateTurnResponse,
      },
      { status: 500 },
    );
  }
}
