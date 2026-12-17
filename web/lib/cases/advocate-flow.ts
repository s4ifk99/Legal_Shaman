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
import { buildActionPlan } from "@/lib/cases/build-action-plan";
import { detectDisputeKind } from "@/lib/cases/dispute-context";
import { deriveNationAnswers, nationFromAnswers } from "@/lib/cases/nation";
import { isVagueAnswer, locationWasAsked } from "@/lib/cases/advisor-rules";
import { isUiActionText, understandMatter } from "@/lib/cases/understand-matter";

/** Chip shown instead of re-asking for a location once we have asked once. */
export const ADD_TOWN_CHIP = "Add my town for local matches";
const LOCATION_ASK_TEXT = "What town or postcode are you near so I can match local help?";

export function advocateModeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return process.env.NEXT_PUBLIC_V3_ADVOCATE === "1" || process.env.NEXT_PUBLIC_V3_ADVOCATE === "true";
}

export function createAdvocateWelcome(opts?: { allowUpload?: boolean }): FlowMessage[] {
  const uploadHint = opts?.allowUpload
    ? ", or upload a letter or photo"
    : "";
  return [
    {
      id: "welcome-advocate-1",
      role: "shaman",
      text: `Tell me what happened in a sentence or two${uploadHint}. I will give you a practical checklist and free services straight away, then we can narrow it down together.`,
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
  
  // Auto-detect matter type / goal from understanding (typo-tolerant).
  if (story && !isUiActionText(story)) {
    const understood = understandMatter(story);
    if (!facts.matterType || facts.matterType === "general") {
      facts.matterType = understood.matterLabel || kind || facts.matterType;
    }
    if (!facts.goal) {
      facts.goal = understood.goal;
    }
  } else if (!facts.matterType && kind) {
    facts.matterType = kind;
  }
  
  // Extract location if mentioned
  if (!facts.location && state.answers.solicitorLocation) {
    facts.location = state.answers.solicitorLocation;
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
    const turnCount = state.messages.filter((m) => m.role === "you").length;
    const hasChecklist = state.messages.some(
      (m) => m.role === "shaman" && m.checklist && m.checklist.length > 0,
    );
    const vagueTurns =
      state.answers.vagueTurns ?? state.answers.caseFacts?.vagueTurns ?? 0;

    const request: AdvocateTurnRequest = {
      userMessage,
      conversationHistory,
      currentFacts,
      matterType,
      nation: nationFromAnswers(state.answers),
      turnCount,
      hasChecklist,
      vagueTurns,
      priorSummary: state.answers.caseSummary ?? null,
      fullStory: state.answers.disputeStory || state.summary || "",
      priorRouting: state.answers.helpRouting ?? null,
      chatId: state.chatId ?? null,
      locationAsked: locationWasAsked(
        state.messages.filter((m) => m.role === "shaman").map((m) => m.text),
      ),
    };

    const res = await fetch(resolveApiUrl("/api/cases/turn"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (res.status === 401 || res.status === 403) {
      // Session expired or consent missing: let the shell swap the composer for the sign-in / consent card.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("ls-auth-required", { detail: res.status }));
      }
      return null;
    }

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

  // The "add my town" chip opens the location question locally, without a model turn.
  if (text.toLowerCase() === ADD_TOWN_CHIP.toLowerCase()) {
    const askMsg: FlowMessage = { id: mid(), role: "shaman", text: LOCATION_ASK_TEXT };
    return {
      state: { ...state, messages: [...messages, askMsg] },
      shouldPersist: true,
      planReady: false,
      needsExplain: false,
      shamanBurst: [askMsg.text],
    };
  }

  // If this is the first user message, detect matter type from their story
  let next: FlowState = {
    ...state,
    messages,
  };

  // Update story and detect kind (skip UI chip clicks as story substance).
  const priorStory = state.answers.disputeStory || "";
  const story = isUiActionText(text)
    ? priorStory || text
    : priorStory + (priorStory ? "\n\n" : "") + text;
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
  if (turnResponse?.chatId) next = { ...next, chatId: turnResponse.chatId };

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

  // Update facts, routing, and summary from LLM + deterministic rules response
  const extractedLocation = turnResponse.updatedFacts.location?.trim() || "";
  next.answers = {
    ...next.answers,
    caseFacts: turnResponse.updatedFacts,
    ...(extractedLocation ? { solicitorLocation: extractedLocation } : {}),
    ...(turnResponse.helpRouting ? { helpRouting: turnResponse.helpRouting } : {}),
    ...(turnResponse.caseSummary ? { caseSummary: turnResponse.caseSummary } : {}),
    vagueTurns: turnResponse.updatedFacts.vagueTurns ?? next.answers.vagueTurns ?? 0,
    escalatedToSummary:
      turnResponse.escalatedToSummary ?? next.answers.escalatedToSummary ?? false,
  };

  // Update location/nation if extracted by the model
  if (extractedLocation) {
    Object.assign(
      next.answers,
      deriveNationAnswers(next.answers, `${story}\n${extractedLocation}`),
    );
  }

  // If routing needs a solicitor or mediator and we still lack a location, ask once (never on vague turns or once solicitorLocation is set)
  let replyText = turnResponse.reply;
  const routing = turnResponse.helpRouting;
  const needsPerson = Boolean(routing?.needsSolicitor || routing?.needsMediator);
  const hasLocation = Boolean(
    next.answers.solicitorLocation?.trim() || turnResponse.updatedFacts.location?.trim(),
  );
  const isVague = isVagueAnswer(text);
  const alreadyAskedLocation =
    locationWasAsked(state.messages.filter((m) => m.role === "shaman").map((m) => m.text)) ||
    state.messages.some(
      (m) => m.role === "shaman" && /\b(town|postcode|post\s+code|city|where are you based)\b/i.test(m.text),
    );
  let quickReplies: string[] = turnResponse.quickReplies?.slice(0, 4) || [];

  if (
    needsPerson &&
    !hasLocation &&
    !alreadyAskedLocation &&
    !isVague &&
    !turnResponse.escalatedToSummary &&
    !/\b(town|postcode|post\s+code|city)\b/i.test(replyText)
  ) {
    replyText = `${replyText}\n\n${LOCATION_ASK_TEXT}`;
    quickReplies = ["Online or phone is fine", "Not sure"];
  } else if (
    needsPerson &&
    !hasLocation &&
    alreadyAskedLocation &&
    !isVague &&
    !turnResponse.escalatedToSummary
  ) {
    // Asked once already: offer a small chip instead of asking again.
    quickReplies = [...quickReplies.filter((q) => !/town|postcode/i.test(q)).slice(0, 2), ADD_TOWN_CHIP];
  } else if (isVague && !turnResponse.escalatedToSummary && quickReplies.length > 0) {
    const base = quickReplies.filter((q) => !/^(?:none of these|not sure|online or phone is fine)$/i.test(q.trim()));
    quickReplies = [...base.slice(0, 2), "None of these", "Not sure"];
  } else if (
    quickReplies.length > 0 &&
    !quickReplies.some((q) => /^not sure$/i.test(q.trim()))
  ) {
    quickReplies = [...quickReplies.slice(0, 3), "Not sure"];
  }

  // Add advocate reply to messages (with sources, preemptive quick replies, and checklist)
  const advocateMsg: FlowMessage = {
    id: mid(),
    role: "shaman",
    text: replyText,
    sources: turnResponse.sources.length > 0 ? turnResponse.sources : undefined,
    quickReplies: quickReplies.length > 0 ? quickReplies : undefined,
    checklist:
      turnResponse.checklist && turnResponse.checklist.length > 0
        ? turnResponse.checklist.slice(0, 5)
        : undefined,
  };

  next.messages = [...next.messages, advocateMsg];

  // Respect the deterministic display gate (blocks small talk like "hello how are you")
  const showPlan = Boolean(turnResponse.showPlan);
  let planReady = false;
  if (showPlan) {
    const built = buildActionPlan({
      story,
      title: turnResponse.caseSummary?.headline || next.title || "Your situation",
      fundingKnowledge: next.fundingKnowledge,
      fundingPreference: next.fundingPreference,
      answers: next.answers,
      disputeKind: next.disputeKind || next.answers.disputeKind || null,
      optionsExplanation: next.optionsExplanation,
    });
    next.actionPlan = {
      ...built,
      // Preserve already-fetched enrichment until cache key changes
      freeServices: state.actionPlan?.freeServices?.length
        ? state.actionPlan.freeServices
        : built.freeServices,
      matchedSolicitors: state.actionPlan?.matchedSolicitors ?? built.matchedSolicitors,
      matchedMediators: state.actionPlan?.matchedMediators ?? built.matchedMediators,
      solicitorLocation: next.answers.solicitorLocation || built.solicitorLocation || null,
      helpRouting: routing ?? state.actionPlan?.helpRouting,
      caseSummary: turnResponse.caseSummary ?? state.actionPlan?.caseSummary,
    };
    planReady = true;
  }

  next.phase = turnResponse.shouldResearch
    ? "await_explain"
    : turnResponse.shouldFindHelp
      ? "intent_fork"
      : "collect_story";

  return {
    state: next,
    shouldPersist: true,
    planReady,
    needsExplain: turnResponse.shouldResearch,
    shamanBurst: [advocateMsg.text],
  };
}
