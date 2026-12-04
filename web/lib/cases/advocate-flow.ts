/**
 * Advocate mode flow: conversational agent with case memory
 * Extends the existing flow.ts with advocate-aware behavior when NEXT_PUBLIC_V3_ADVOCATE=1
 */

import type {
  FlowState,
  FlowMessage,
  FlowAdvanceResult,
} from "@/lib/cases/flow";
import type { CaseFacts, AdvocateTurnRequest, AdvocateTurnResponse } from "@/lib/cases/advocate-types";
import { resolveApiUrl } from "@/lib/site/api-url";
import { detectDisputeKind } from "@/lib/cases/dispute-context";
import { deriveNationAnswers, nationFromAnswers } from "@/lib/cases/nation";

export function advocateModeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return process.env.NEXT_PUBLIC_V3_ADVOCATE === "1" || process.env.NEXT_PUBLIC_V3_ADVOCATE === "true";
}

export function createAdvocateWelcome(): FlowMessage[] {
  return [
    {
      id: "welcome-advocate-1",
      role: "shaman",
      text: "This is the Shaman. I'm an agent that jots down the important details of your situation first, before recommending a course of action.",
    },
    {
      id: "welcome-advocate-2",
      role: "shaman",
      text: "Tell me what's going on — I'll note the key facts, ask targeted questions, then we'll look at your options together.",
    },
  ];
}

export function extractFactsFromState(state: FlowState): CaseFacts {
  const story = state.answers.disputeStory || state.summary || "";
  const kind = state.disputeKind || state.answers.disputeKind;
  
  // Start with any facts we've already noted
  const facts: CaseFacts = {
    ...(state.answers.caseFacts || {}),
  };
  
  // Auto-detect matter type if not already set
  if (!facts.matterType && kind) {
    facts.matterType = kind;
  }
  
  // Extract location if mentioned
  if (!facts.location && state.answers.solicitorLocation) {
    facts.location = state.answers.solicitorLocation;
  }
  
  // Extract goal if mentioned
  if (!facts.goal && story) {
    // Simple heuristic extraction — LLM will refine
    const goalMatch = story.match(/(?:I want to|need to|trying to|goal is to)\s+([^.!?]{5,80})/i);
    if (goalMatch) {
      facts.goal = goalMatch[1]!.trim();
    }
  }
  
  return facts;
}

function buildConversationHistory(state: FlowState): Array<{ role: "user" | "assistant"; content: string }> {
  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  
  // Convert flow messages to conversation history format
  for (const msg of state.messages.slice(-10)) { // Keep last 10 messages
    if (msg.role === "you") {
      history.push({ role: "user", content: msg.text });
    } else if (msg.role === "shaman") {
      history.push({ role: "assistant", content: msg.text });
    }
  }
  
  return history;
}

export async function fetchAdvocateTurn(
  userMessage: string,
  state: FlowState,
): Promise<AdvocateTurnResponse | null> {
  try {
    const currentFacts = extractFactsFromState(state);
    const conversationHistory = buildConversationHistory(state);
    const matterType = state.disputeKind || state.answers.disputeKind || null;
    
    const request: AdvocateTurnRequest = {
      userMessage,
      conversationHistory,
      currentFacts,
      matterType,
      nation: nationFromAnswers(state.answers),
    };
    
    const res = await fetch(resolveApiUrl("/api/cases/turn"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { fallback?: AdvocateTurnResponse };
      // Server may provide a fallback response even on error
      return data.fallback || null;
    }
    
    const response = (await res.json()) as AdvocateTurnResponse;
    return response;
  } catch (err) {
    console.error("[advocate-flow] fetchAdvocateTurn failed:", err);
    return null;
  }
}

function mid(): string {
  return `m-adv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function advanceAdvocateFlow(
  state: FlowState,
  userText: string,
): Promise<FlowAdvanceResult> {
  const text = userText.trim();
  if (!text) {
    return {
      state,
      shouldPersist: false,
      planReady: false,
      needsExplain: false,
      shamanBurst: [],
    };
  }

  // Add user message to flow
  const messages: FlowMessage[] = [
    ...state.messages,
    { id: mid(), role: "you", text },
  ];

  // If this is the first user message, detect matter type from their story
  let next: FlowState = {
    ...state,
    messages,
  };

  // Update story and detect kind
  const story = (state.answers.disputeStory || "") + (state.answers.disputeStory ? "\n\n" : "") + text;
  const kind = detectDisputeKind(story);
  
  next.answers = {
    ...next.answers,
    disputeStory: story,
  };
  next.disputeKind = kind;
  next.answers.disputeKind = kind;
  // Store the user's nation as soon as a postcode / place in what they say tells us.
  Object.assign(next.answers, deriveNationAnswers(next.answers, story));
  next.title = next.title || story.slice(0, 72).trim() + (story.length > 72 ? "…" : "");
  next.summary = story;

  // Call advocate turn API
  const turnResponse = await fetchAdvocateTurn(text, next);

  if (!turnResponse) {
    // Fallback to simple acknowledgement if API fails
    const fallbackMsg = {
      id: mid(),
      role: "shaman" as const,
      text: "I'm having trouble processing that right now. Could you rephrase what happened?",
    };
    return {
      state: { ...next, messages: [...next.messages, fallbackMsg] },
      shouldPersist: true,
      planReady: false,
      needsExplain: false,
      shamanBurst: [fallbackMsg.text],
    };
  }

  // Update facts from LLM response
  next.answers = {
    ...next.answers,
    caseFacts: turnResponse.updatedFacts,
  };

  // Add advocate reply to messages (with sources if any)
  const advocateMsg: FlowMessage = {
    id: mid(),
    role: "shaman",
    text: turnResponse.reply,
    sources: turnResponse.sources.length > 0 ? turnResponse.sources : undefined,
  };

  next.messages = [...next.messages, advocateMsg];
  next.phase = turnResponse.shouldResearch
    ? "await_explain"
    : turnResponse.shouldFindHelp
      ? "intent_fork"
      : "collect_story";

  return {
    state: next,
    shouldPersist: true,
    planReady: false,
    needsExplain: turnResponse.shouldResearch,
    shamanBurst: [advocateMsg.text],
  };
}
