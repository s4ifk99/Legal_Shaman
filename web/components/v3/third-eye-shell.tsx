"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { History, MoreHorizontal } from "lucide-react";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";
import { ThirdEyeInput } from "@/components/v3/third-eye-input";
import { ActionPlanView } from "@/components/v3/action-plan-view";
import { RothkoField } from "@/components/v3/rothko-field";
import { CaseFactsPanel } from "@/components/v3/case-facts-panel";
import {
  ChatHistoryPanel,
  type ChatListItem,
} from "@/components/v3/chat-history-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  advanceFlow,
  applyExplanation,
  createInitialFlow,
  localOptionsExplanation,
  quickRepliesForPhase,
  shamanPromptForPhase,
  typingDelayMs,
  type FlowMessage,
  type FlowState,
} from "@/lib/cases/flow";
import {
  advocateModeEnabled,
  advanceAdvocateFlow,
  extractFactsFromState,
} from "@/lib/cases/advocate-flow";
import type { ActionPlanSolicitor, CaseRecord } from "@/lib/cases/types";
import { freeServicesForKind } from "@/lib/cases/free-services";
import { nationFromAnswers } from "@/lib/cases/nation";
import { jurisdictionForNation } from "@/lib/coherence/serviceCoverage";
import {
  CASE_SNAPSHOT_KEY,
  clearFlowResume,
  consumeResultsIntent,
  loadFlowResume,
  markResultsIntent,
  saveFlowResume,
} from "@/lib/cases/flow-resume";
import { resolveApiUrl } from "@/lib/site/api-url";
import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";
import { ChatDisclosure } from "@/components/account/chat-disclosure";
import { CHAT_SIGNIN_REASON } from "@/lib/privacy/chat-disclosure";

const PERSIST_MS = 12_000;
/** Loop budget is ~45s server-side; headroom for compile + network. */
const EXPLAIN_MS = 70_000;
/** Deep-link / guide A/B draft kept across the sign-in gate. */
const GUIDE_ASK_PREFILL_KEY = "ls_guide_ask_prefill";

function readGuideAskPrefill(): string {
  if (typeof window === "undefined") return "";
  try {
    return (sessionStorage.getItem(GUIDE_ASK_PREFILL_KEY) || "").trim();
  } catch {
    return "";
  }
}

function writeGuideAskPrefill(text: string) {
  if (typeof window === "undefined") return;
  try {
    const trimmed = text.trim();
    if (trimmed) sessionStorage.setItem(GUIDE_ASK_PREFILL_KEY, trimmed);
    else sessionStorage.removeItem(GUIDE_ASK_PREFILL_KEY);
  } catch {
    /* private mode / quota */
  }
}

function saveCaseSnapshot(state: FlowState) {
  try {
    const kind = state.disputeKind || state.answers.disputeKind || null;
    const plan = state.actionPlan
      ? {
          ...state.actionPlan,
          freeServices:
            state.actionPlan.freeServices?.length
              ? state.actionPlan.freeServices
              : freeServicesForKind(
                kind,
                state.answers.disputeStory || state.summary,
                nationFromAnswers(state.answers),
              ),
        }
      : null;
    sessionStorage.setItem(
      CASE_SNAPSHOT_KEY,
      JSON.stringify({
        title: state.title,
        summary: state.summary,
        matterType: kind,
        fundingPreference: state.fundingPreference,
        actionPlan: plan,
        profileAnswers: state.answers,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    /* ignore quota */
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function persistCase(state: FlowState, caseId: string | null): Promise<string | null> {
  try {
    const res = await fetch(resolveApiUrl("/api/cases"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: caseId || undefined,
        title: state.title || "Your situation",
        summary: state.summary || state.answers.disputeStory || null,
        matterType: state.disputeKind || state.answers.disputeKind || null,
        locationHint: state.answers.solicitorLocation || null,
        jurisdiction: jurisdictionForNation(nationFromAnswers(state.answers)),
        status: state.actionPlan ? "exploring" : "open",
        fundingKnowledge: state.fundingKnowledge,
        fundingPreference: state.fundingPreference,
        fundingNotes: state.fundingNotes || null,
        profileAnswers: state.answers,
        actionPlan: state.actionPlan,
        sessionSnapshot: {
          whatHappened: state.answers.disputeStory || state.summary,
          goal: state.title,
          disputeKind: state.disputeKind || state.answers.disputeKind,
          disputeAnswers: state.answers.disputeAnswers,
          optionsExplanation: state.optionsExplanation,
          legalAidAnswers: state.answers.legalAidAnswers,
          legalAidLikelihood: state.answers.legalAidLikelihood,
          wantSpeakToSomeone: state.answers.wantSpeakToSomeone,
          solicitorMatchMode: state.answers.solicitorMatchMode,
          solicitorLocation: state.answers.solicitorLocation,
          freeServicesTried: state.answers.freeServicesTried,
          flowPhase: state.phase,
          messages: state.messages.slice(-40),
        },
      }),
    });
    if (!res.ok) return caseId;
    const data = (await res.json()) as { case: CaseRecord };
    return data.case.id;
  } catch {
    return caseId;
  }
}

async function fetchExplanation(state: FlowState): Promise<string[]> {
  try {
    const res = await fetch(resolveApiUrl("/api/cases/explain"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: state.disputeKind || state.answers.disputeKind || "general",
        story: state.answers.disputeStory || state.summary || state.title,
        disputeAnswers: state.answers.disputeAnswers || {},
        nation: nationFromAnswers(state.answers),
        location: state.answers.solicitorLocation || null,
      }),
    });
    if (!res.ok) return localOptionsExplanation(state);
    const data = (await res.json()) as {
      explanationMessages?: string[];
      explanationText?: string;
    };
    if (data.explanationMessages?.length) return data.explanationMessages;
    if (data.explanationText?.trim()) {
      return data.explanationText
        .split(/\n\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return localOptionsExplanation(state);
  } catch {
    return localOptionsExplanation(state);
  }
}

function clipLinkLabel(label: string, href: string): string {
  const cleaned = label.replace(/\s+/g, " ").trim();
  if (cleaned && cleaned.toLowerCase() !== "source") {
    return cleaned.length > 44 ? `${cleaned.slice(0, 42)}…` : cleaned;
  }
  try {
    const path = href.startsWith("http") ? new URL(href).pathname : href;
    const seg = decodeURIComponent(path.split("/").filter(Boolean).pop() || "");
    const pretty = seg.replace(/[-_]+/g, " ").replace(/\.md$/i, "").trim();
    if (pretty) return pretty.length > 44 ? `${pretty.slice(0, 42)}…` : pretty;
  } catch {
    /* keep fallback */
  }
  return "Source";
}

function linkClass(isYou: boolean): string {
  return isYou
    ? "break-all underline decoration-white/70 underline-offset-2 hover:decoration-white"
    : "break-all font-medium text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary";
}

/** Render markdown [label](url) — http(s) or site-relative — and bare https links. */
function ChatText({ text, isYou }: { text: string; isYou: boolean }) {
  const parts = text.split(
    /(\[[^\]]+\]\((?:https?:\/\/[^)\s]+|\/[^)\s]+)\)|https?:\/\/[^\s)]+)/g,
  );
  return (
    <>
      {parts.map((part, i) => {
        const md = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)$/);
        if (md) {
          const href = md[2]!;
          const external = /^https?:\/\//i.test(href);
          return (
            <a
              key={i}
              href={href}
              {...(external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className={linkClass(isYou)}
              title={href}
            >
              {clipLinkLabel(md[1]!, href)}
            </a>
          );
        }
        if (/^https?:\/\//.test(part)) {
          return (
            <a
              key={i}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass(isYou)}
              title={part}
            >
              {clipLinkLabel("Source", part)}
            </a>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

function stripTrailingShaman(state: FlowState, count: number): FlowState {
  if (count <= 0) return state;
  const msgs = [...state.messages];
  let removed = 0;
  for (let i = msgs.length - 1; i >= 0 && removed < count; i -= 1) {
    if (msgs[i]?.role === "shaman") {
      msgs.splice(i, 1);
      removed += 1;
    }
  }
  return { ...state, messages: msgs };
}

function appendShaman(state: FlowState, text: string, meta?: Partial<FlowMessage>): FlowState {
  const msg: FlowMessage = {
    id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: "shaman",
    text,
    ...(meta?.sources ? { sources: meta.sources } : {}),
    ...(meta?.quickReplies ? { quickReplies: meta.quickReplies } : {}),
    ...(meta?.checklist ? { checklist: meta.checklist } : {}),
  };
  return { ...state, messages: [...state.messages, msg] };
}

function withPlanServices(state: FlowState): FlowState {
  if (!state.actionPlan) return state;
  const kind = state.disputeKind || state.answers.disputeKind || null;
  const story = state.answers.disputeStory || state.summary || "";
  return {
    ...state,
    actionPlan: {
      ...state.actionPlan,
      freeServices: state.actionPlan.freeServices?.length
        ? state.actionPlan.freeServices
        : freeServicesForKind(kind, story, nationFromAnswers(state.answers)),
    },
  };
}

function enrichmentCacheKey(state: FlowState): string {
  const kind = state.disputeKind || state.answers.disputeKind || "general";
  const location = (
    state.answers.solicitorLocation ||
    state.answers.caseFacts?.location ||
    ""
  )
    .trim()
    .toLowerCase();
  const routing = state.actionPlan?.helpRouting || state.answers.helpRouting;
  const area = state.actionPlan?.caseSummary?.category.area || state.answers.caseSummary?.category.area || "";
  const routingKey = routing
    ? `${routing.needsFreeAdvice ? 1 : 0}:${routing.needsMediator ? 1 : 0}:${routing.needsSolicitor ? 1 : 0}:${routing.legalAidOnly ? 1 : 0}:${routing.urgency}`
    : "none";
  return `${kind}|${area}|${location}|${routingKey}`;
}

async function fetchMatchedProviders(opts: {
  providerType: "solicitor" | "mediator";
  kind: string | null;
  area?: string;
  story: string;
  locationHint: string;
  nation: string;
  legalAidOnly?: boolean;
}): Promise<ActionPlanSolicitor[]> {
  try {
    const isOnlinePref = /online|phone|remote/i.test(opts.locationHint);
    const res = await fetch(resolveApiUrl("/api/cases/recommend-solicitors"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerType: opts.providerType,
        kind: opts.kind || "general",
        area: opts.area || undefined,
        story: opts.story,
        locationHint: isOnlinePref ? "" : opts.locationHint,
        mode: isOnlinePref ? "online" : opts.locationHint ? "local" : "unsure",
        nation: opts.nation,
        legalAidOnly: Boolean(opts.legalAidOnly),
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      solicitors?: ActionPlanSolicitor[];
      mediators?: ActionPlanSolicitor[];
    };
    const list =
      opts.providerType === "mediator"
        ? data.mediators || data.solicitors || []
        : data.solicitors || [];
    return list.slice(0, 3);
  } catch {
    return [];
  }
}

async function enrichPlanServices(state: FlowState): Promise<FlowState> {
  if (!state.actionPlan) return state;
  const kind = state.disputeKind || state.answers.disputeKind || null;
  const story = state.answers.disputeStory || state.summary || state.title || "";
  const nation = nationFromAnswers(state.answers);
  const locationHint = (
    state.answers.solicitorLocation ||
    state.answers.caseFacts?.location ||
    ""
  ).trim();
  const routing = state.actionPlan.helpRouting || state.answers.helpRouting;
  const area =
    state.actionPlan.caseSummary?.category.area ||
    state.answers.caseSummary?.category.area ||
    undefined;
  let next = withPlanServices(state);

  const shouldMatchMediators = Boolean(routing?.needsMediator && locationHint);
  const shouldMatchSolicitors = Boolean(routing?.needsSolicitor && locationHint);

  const [servicesRes, mediators, solicitors] = await Promise.all([
    fetch(resolveApiUrl("/api/cases/recommend-services"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        story,
        nation,
        location: locationHint || null,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          services?: Array<{
            id: string;
            name: string;
            blurb: string;
            url?: string;
            phone?: string;
          }>;
        };
      })
      .catch(() => null),
    shouldMatchMediators
      ? fetchMatchedProviders({
          providerType: "mediator",
          kind,
          area,
          story,
          locationHint,
          nation: nation || "unknown",
        })
      : Promise.resolve(null),
    shouldMatchSolicitors
      ? fetchMatchedProviders({
          providerType: "solicitor",
          kind,
          area,
          story,
          locationHint,
          nation: nation || "unknown",
          legalAidOnly: Boolean(routing?.legalAidOnly),
        })
      : Promise.resolve(null),
  ]);

  if (next.actionPlan) {
    next = {
      ...next,
      actionPlan: {
        ...next.actionPlan,
        ...(servicesRes?.services?.length ? { freeServices: servicesRes.services } : {}),
        ...(mediators !== null ? { matchedMediators: mediators } : {}),
        ...(solicitors !== null ? { matchedSolicitors: solicitors } : {}),
        ...(locationHint ? { solicitorLocation: locationHint } : {}),
      },
    };
  }

  return next;
}

export function ThirdEyeShell({ initialQuery = "" }: { initialQuery?: string } = {}) {
  const router = useRouter();
  const { user, loading, openAuth } = useBookmarks();
  const advocateMode = advocateModeEnabled();
  const [flow, setFlow] = useState<FlowState>(() => createInitialFlow(true, advocateMode));
  const [caseId, setCaseId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  /** Measured research / explain in flight — hourglass + Rothko cycling. */
  const [researching, setResearching] = useState(false);
  const [rothkoPulse, setRothkoPulse] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [customPlaceholder, setCustomPlaceholder] = useState<string | null>(null);
  const [prefillQuery, setPrefillQuery] = useState(() => initialQuery.trim());
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [chatList, setChatList] = useState<ChatListItem[]>([]);
  const [chatListLoading, setChatListLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [openingChatId, setOpeningChatId] = useState<string | null>(null);
  const flowRef = useRef(flow);
  const caseIdRef = useRef(caseId);
  const submittingRef = useRef(false);
  const pendingPromptRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const lastTrackedPhase = useRef<string | null>(null);
  const lastEnrichmentKeyRef = useRef<string>("");
  const signedIn = Boolean(user);
  const wasSignedIn = useRef(false);
  const [consentTicked, setConsentTicked] = useState(false);
  const [consentDone, setConsentDone] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const serverSyncedFor = useRef<string | null>(null);
  const needsConsent = signedIn && !user?.privacyConsented && !consentDone;
  /** Account (and consent) required before the first message. */
  const composerGate: "signin" | "consent" | null = loading
    ? null
    : !signedIn
      ? "signin"
      : needsConsent
        ? "consent"
        : null;

  useEffect(() => {
    flowRef.current = flow;
  }, [flow]);

  useEffect(() => {
    caseIdRef.current = caseId;
  }, [caseId]);

  // Journey: every flow phase change (story → options → legal aid → plan…).
  useEffect(() => {
    if (!hydrated) return;
    if (lastTrackedPhase.current === flow.phase) return;
    lastTrackedPhase.current = flow.phase;
    captureProductEvent(JOURNEY_EVENTS.shamanPhaseChanged, {
      phase: flow.phase,
      dispute_kind: flow.disputeKind || flow.answers.disputeKind || null,
      has_plan: Boolean(flow.actionPlan),
      signed_in: signedIn,
    });
  }, [flow.phase, flow.disputeKind, flow.answers.disputeKind, flow.actionPlan, hydrated, signedIn]);

  // Restore in-progress chat (guest or returning user).
  useEffect(() => {
    const fromUrl = initialQuery.trim();
    if (fromUrl) {
      writeGuideAskPrefill(fromUrl);
      setPrefillQuery(fromUrl);
    } else {
      const stored = readGuideAskPrefill();
      if (stored) setPrefillQuery(stored);
    }

    const resumed = loadFlowResume();
    const onlyWelcome =
      resumed?.state &&
      resumed.state.phase === "collect_story" &&
      resumed.state.messages.filter((m) => m.role === "you").length === 0;
    if (resumed?.state && !onlyWelcome) {
      setFlow(resumed.state);
      flowRef.current = resumed.state;
      if (resumed.caseId) {
        setCaseId(resumed.caseId);
        caseIdRef.current = resumed.caseId;
      }
    } else {
      const fresh = createInitialFlow(true, advocateMode);
      setFlow(fresh);
      flowRef.current = fresh;
    }
    setHydrated(true);
  }, [advocateMode, initialQuery]);

  // Signed in + consented: import a local-only chat, or resume the latest server chat on a new device.
  useEffect(() => {
    if (loading || !hydrated || !user || needsConsent) return;
    if (serverSyncedFor.current === user.id) return;
    serverSyncedFor.current = user.id;
    void (async () => {
      try {
        const local = flowRef.current;
        const localUserMsgs = local.messages.filter((m) => m.role === "you").length;
        const res = await fetch(resolveApiUrl("/api/chats?latest=1"));
        if (!res.ok) return;
        const data = (await res.json()) as {
          chat: { id: string; caseId: string | null; state: FlowState | null } | null;
        };
        const server = data.chat;
        const serverState = server?.state && Array.isArray(server.state.messages) ? server.state : null;
        const serverUserMsgs = serverState ? serverState.messages.filter((m) => m.role === "you").length : 0;
        if (localUserMsgs === 0 && server && serverState) {
          const resumed: FlowState = { ...serverState, chatId: server.id };
          setFlow(resumed);
          flowRef.current = resumed;
          if (server.caseId) {
            setCaseId(server.caseId);
            caseIdRef.current = server.caseId;
          }
          return;
        }
        if (server && serverState && local.chatId === server.id && serverUserMsgs > localUserMsgs) {
          const resumed: FlowState = { ...serverState, chatId: server.id };
          setFlow(resumed);
          flowRef.current = resumed;
          return;
        }
        if (localUserMsgs > 0 && !local.chatId) {
          const imp = await fetch(resolveApiUrl("/api/chats"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: local, caseId: caseIdRef.current }),
          });
          if (imp.ok) {
            const { chatId } = (await imp.json()) as { chatId: string };
            const withId: FlowState = { ...flowRef.current, chatId };
            setFlow(withId);
            flowRef.current = withId;
          }
        }
      } catch {
        /* offline: local resume still works */
      }
    })();
  }, [loading, hydrated, user, needsConsent]);

  const refreshChatList = useCallback(async () => {
    if (!user) {
      setChatList([]);
      return;
    }
    setChatListLoading(true);
    try {
      const res = await fetch(resolveApiUrl("/api/chats"));
      if (!res.ok) {
        if (res.status === 401) setChatList([]);
        return;
      }
      const data = (await res.json()) as { chats?: ChatListItem[] };
      setChatList(Array.isArray(data.chats) ? data.chats : []);
    } catch {
      /* offline: keep last list */
    } finally {
      setChatListLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (loading) return;
    void refreshChatList();
  }, [loading, user, refreshChatList]);

  // Keep the server resume snapshot current (debounced).
  useEffect(() => {
    if (!hydrated || !signedIn || !flow.chatId) return;
    const chatId = flow.chatId;
    const t = window.setTimeout(() => {
      void fetch(resolveApiUrl("/api/chats/" + encodeURIComponent(chatId)), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: flowRef.current, caseId: caseIdRef.current }),
      }).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [flow, caseId, hydrated, signedIn]);

  // Refresh the sidebar when a new chat id appears (first saved turn).
  useEffect(() => {
    if (!hydrated || !signedIn || !flow.chatId) return;
    const t = window.setTimeout(() => {
      void refreshChatList();
    }, 800);
    return () => window.clearTimeout(t);
  }, [flow.chatId, flow.title, hydrated, signedIn, refreshChatList]);

  // Turn API said 401/403: session expired or consent missing.
  useEffect(() => {
    const onAuth = (e: Event) => {
      const code = (e as CustomEvent<number>).detail;
      if (code === 403) {
        setConsentDone(false);
        setStatus("Please confirm how we store your chats to continue.");
      } else {
        setStatus("Please sign in again to continue.");
        openAuth("case");
      }
    };
    window.addEventListener("ls-auth-required", onAuth);
    return () => window.removeEventListener("ls-auth-required", onAuth);
  }, [openAuth]);

  const acceptConsent = useCallback(async () => {
    if (!consentTicked) {
      setConsentError("Tick the box to continue.");
      return;
    }
    setConsentError(null);
    const res = await fetch(resolveApiUrl("/api/account/consent"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept: true }),
    }).catch(() => null);
    if (res?.ok) {
      setConsentDone(true);
      setStatus(null);
    } else {
      setConsentError("Couldn't save that. Please try again.");
    }
  }, [consentTicked]);

  // After login: keep chat, sync to server, honour “open results” intent.
  useEffect(() => {
    if (loading || !hydrated) return;
    if (signedIn && !wasSignedIn.current) {
      wasSignedIn.current = true;
      const live = flowRef.current;
      saveFlowResume(live, caseIdRef.current);
      if (live.phase !== "collect_story" || live.messages.length > 1) {
        void (async () => {
          setStatus("Saving your chat…");
          const id =
            (await withTimeout(persistCase(live, caseIdRef.current), PERSIST_MS, caseIdRef.current)) ||
            caseIdRef.current;
          if (id) {
            setCaseId(id);
            caseIdRef.current = id;
            saveFlowResume(live, id);
          }
          if (live.actionPlan) saveCaseSnapshot(live);
          setStatus(null);
          if (consumeResultsIntent()) {
            router.push("/my-case");
          }
        })();
      } else if (consumeResultsIntent()) {
        router.push("/my-case");
      }
    }
    if (!signedIn) wasSignedIn.current = false;
  }, [loading, signedIn, hydrated, router]);

  useEffect(() => {
    if (!hydrated) return;
    saveFlowResume(flow, caseId);
  }, [flow, caseId, hydrated]);

  const scrollThreadToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setHasNewBelow(false);
  }, []);

  const handleThreadScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 96;
    isNearBottomRef.current = near;
    if (near) setHasNewBelow(false);
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      setHasNewBelow(false);
    } else if (flow.messages.length > 1) {
      setHasNewBelow(true);
    }
  }, [flow.messages.length, typing]);

  const revealBurst = useCallback(async (base: FlowState, burst: string[]) => {
    const trailing = base.messages.slice(-burst.length);
    let live = stripTrailingShaman(base, burst.length);
    setFlow(live);
    flowRef.current = live;
    for (let i = 0; i < burst.length; i += 1) {
      const line = burst[i]!;
      const orig = trailing[i];
      setTyping(true);
      await sleep(typingDelayMs(line));
      setTyping(false);
      live = appendShaman(live, line, orig?.role === "shaman" ? orig : undefined);
      setFlow(live);
      flowRef.current = live;
      setRothkoPulse((n) => n + 1);
    }
    return live;
  }, []);

  const runExplain = useCallback(
    async (state: FlowState, id: string | null) => {
      const isResearch =
        state.answers.helpIntent === "research" || !state.answers.helpIntent;
      setResearching(true);
      setStatus(
        isResearch
          ? "Looking up official guidance…"
          : "Putting options together…",
      );
      setTyping(true);
      try {
        const explanation = await withTimeout(
          fetchExplanation(state),
          EXPLAIN_MS,
          localOptionsExplanation(state),
        );
        // Stop the hourglass once answers arrive; Rothko keeps cycling until reveal finishes.
        setTyping(false);
        setResearching(false);
        setRothkoPulse((n) => n + 1);
        const next = applyExplanation(state, explanation);
        const burst: string[] = [];
        for (let i = state.messages.length; i < next.messages.length; i += 1) {
          const m = next.messages[i];
          if (m?.role === "shaman") burst.push(m.text);
        }
        const revealed = await revealBurst(
          { ...next, messages: state.messages },
          burst.length ? burst : explanation,
        );
        if (signedIn) {
          const savedId = await withTimeout(persistCase(revealed, id), PERSIST_MS, id);
          if (savedId) setCaseId(savedId);
        }
        saveFlowResume(revealed, caseIdRef.current);
        setStatus(null);
        return revealed;
      } finally {
        setTyping(false);
        setResearching(false);
      }
    },
    [revealBurst, signedIn],
  );

  const openResults = useCallback(() => {
    saveCaseSnapshot(flowRef.current);
    saveFlowResume(flowRef.current, caseIdRef.current);
    captureProductEvent(JOURNEY_EVENTS.shamanResultsIntent, {
      phase: flowRef.current.phase,
      dispute_kind:
        flowRef.current.disputeKind || flowRef.current.answers.disputeKind || null,
      signed_in: signedIn,
      has_plan: Boolean(flowRef.current.actionPlan),
    });
    if (!signedIn) {
      markResultsIntent();
      openAuth("case");
      setStatus("Create a free account to open and keep your results.");
      return;
    }
    router.push("/my-case");
  }, [signedIn, openAuth, router]);

  const restartChat = useCallback(() => {
    submittingRef.current = false;
    pendingPromptRef.current = null;
    captureProductEvent(JOURNEY_EVENTS.shamanRestart, {
      from_phase: flowRef.current.phase,
      dispute_kind:
        flowRef.current.disputeKind || flowRef.current.answers.disputeKind || null,
    });
    clearFlowResume();
    try {
      sessionStorage.removeItem(CASE_SNAPSHOT_KEY);
    } catch {
      /* ignore */
    }
    const fresh = createInitialFlow(true, advocateMode);
    flowRef.current = fresh;
    lastTrackedPhase.current = null;
    lastEnrichmentKeyRef.current = "";
    caseIdRef.current = null;
    setFlow(fresh);
    setCaseId(null);
    setStatus(null);
    setTyping(false);
    setResearching(false);
    setOpeningChatId(null);
    setHistoryOpen(false);
    setRothkoPulse((n) => n + 1);
  }, [advocateMode]);

  const openPreviousChat = useCallback(
    async (chatId: string) => {
      if (!signedIn || openingChatId) return;
      if (flowRef.current.chatId === chatId) {
        setHistoryOpen(false);
        return;
      }
      setOpeningChatId(chatId);
      setStatus("Opening chat…");
      try {
        const res = await fetch(resolveApiUrl("/api/chats/" + encodeURIComponent(chatId)));
        if (!res.ok) {
          setStatus(res.status === 404 ? "That chat was not found." : "Couldn't open that chat.");
          void refreshChatList();
          return;
        }
        const data = (await res.json()) as {
          chat: {
            id: string;
            caseId: string | null;
            state: FlowState | null;
          };
        };
        const server = data.chat;
        const serverState =
          server?.state && Array.isArray(server.state.messages) ? server.state : null;
        if (!serverState) {
          setStatus("That chat has no saved conversation to reopen.");
          return;
        }
        submittingRef.current = false;
        pendingPromptRef.current = null;
        const resumed: FlowState = { ...serverState, chatId: server.id };
        flowRef.current = resumed;
        lastTrackedPhase.current = null;
        lastEnrichmentKeyRef.current = "";
        caseIdRef.current = server.caseId || null;
        setFlow(resumed);
        setCaseId(server.caseId || null);
        setTyping(false);
        setResearching(false);
        setStatus(null);
        setHistoryOpen(false);
        setRothkoPulse((n) => n + 1);
        saveFlowResume(resumed, server.caseId || null);
        if (resumed.actionPlan) saveCaseSnapshot(resumed);
      } catch {
        setStatus("Couldn't open that chat. Please try again.");
      } finally {
        setOpeningChatId(null);
      }
    },
    [signedIn, openingChatId, refreshChatList],
  );

  const deleteChatById = useCallback(
    async (chatId: string) => {
      if (!chatId) return;
      if (!window.confirm("Delete this chat permanently? This can't be undone.")) return;
      const res = await fetch(resolveApiUrl("/api/chats/" + encodeURIComponent(chatId)), {
        method: "DELETE",
      }).catch(() => null);
      if (res && (res.ok || res.status === 404)) {
        if (flowRef.current.chatId === chatId) {
          restartChat();
        }
        setStatus("Chat deleted.");
        void refreshChatList();
      } else {
        setStatus("Couldn't delete the chat. Please try again.");
      }
    },
    [restartChat, refreshChatList],
  );

  const deleteThisChat = useCallback(async () => {
    const chatId = flowRef.current.chatId;
    if (!chatId) return;
    await deleteChatById(chatId);
  }, [deleteChatById]);

  const canRestart =
    flow.messages.some((m) => m.role === "you") ||
    flow.phase !== "collect_story" ||
    Boolean(flow.actionPlan);

  const onSubmit = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (!signedIn) {
        openAuth("case");
        return;
      }
      if (submittingRef.current) {
        pendingPromptRef.current = trimmed;
        setStatus("Got it — will take that next…");
        return;
      }
      setRothkoPulse((n) => n + 1);

      submittingRef.current = true;
      isNearBottomRef.current = true;
      setCustomPlaceholder(null);
      setStatus(null);
      const fromPhase = flowRef.current.phase;
      const isFirstSearch =
        !flowRef.current.messages.some((m) => m.role === "you");
      if (isFirstSearch) {
        // PostHog goal `b2c_search_started` (also fired from legacy CoherenceApp).
        captureProductEvent(JOURNEY_EVENTS.b2cSearchStarted, {
          search_mode: advocateMode ? "advocate" : "v3",
          path: "/ask-the-shaman",
        });
      }
      captureProductEvent(JOURNEY_EVENTS.shamanMessageSent, {
        phase: fromPhase,
        dispute_kind: flowRef.current.disputeKind || flowRef.current.answers.disputeKind || null,
        message_len: trimmed.length,
        signed_in: signedIn,
        advocate_mode: advocateMode,
        from_guide_prefill: Boolean(readGuideAskPrefill()),
      });
      writeGuideAskPrefill("");
      
      // Use advocate flow when enabled, otherwise legacy flow
      const resultPromise = advocateMode
        ? advanceAdvocateFlow(flowRef.current, trimmed)
        : Promise.resolve(advanceFlow(flowRef.current, trimmed));
      
      void (async () => {
        const result = await resultPromise;
        try {
          let revealed = await revealBurst(result.state, result.shamanBurst);
          let id = caseIdRef.current;

          if (result.needsExplain) {
            revealed = (await runExplain(revealed, id)) || revealed;
            id = caseIdRef.current;
            captureProductEvent(JOURNEY_EVENTS.shamanOptionsShown, {
              phase: revealed.phase,
              dispute_kind: revealed.disputeKind || revealed.answers.disputeKind || null,
            });
          }

          if (result.planReady || revealed.actionPlan) {
            const cacheKey = enrichmentCacheKey(revealed);
            const needsEnrich =
              cacheKey !== lastEnrichmentKeyRef.current ||
              !revealed.actionPlan?.freeServices?.length;
            let withServices = revealed;
            if (needsEnrich) {
              setStatus("Searching who can help…");
              withServices = await withTimeout(
                enrichPlanServices(revealed),
                22_000,
                withPlanServices(revealed),
              );
              lastEnrichmentKeyRef.current = cacheKey;
            }
            setFlow(withServices);
            flowRef.current = withServices;
            saveCaseSnapshot(withServices);
            saveFlowResume(withServices, id);
            captureProductEvent(JOURNEY_EVENTS.shamanPlanReady, {
              phase: withServices.phase,
              dispute_kind:
                withServices.disputeKind || withServices.answers.disputeKind || null,
              free_services: withServices.actionPlan?.freeServices?.length || 0,
              solicitors: withServices.actionPlan?.matchedSolicitors?.length || 0,
              signed_in: signedIn,
            });
            if (signedIn) {
              setStatus("Saving your results…");
              id =
                (await withTimeout(persistCase(withServices, id), PERSIST_MS, id)) || id;
              if (id) setCaseId(id);
              setStatus(null);
            } else {
              setStatus("Results ready — create an account to save and open the full page.");
            }
          } else if (result.shouldPersist && signedIn) {
            setStatus("Saving…");
            id = (await withTimeout(persistCase(revealed, id), PERSIST_MS, id)) || id;
            if (id) setCaseId(id);
            setStatus(null);
          }

          saveFlowResume(flowRef.current, caseIdRef.current);
        } finally {
          submittingRef.current = false;
          const pending = pendingPromptRef.current;
          pendingPromptRef.current = null;
          if (pending) onSubmit(pending);
        }
      })();
    },
    [signedIn, runExplain, revealBurst, advocateMode, openAuth],
  );

  // A reload during research restores `await_explain`, but only onSubmit starts runExplain.
  // Resume it once (after the session check, so persistCase sees the real sign-in state).
  const resumedExplainRef = useRef(false);
  useEffect(() => {
    if (!hydrated || loading || resumedExplainRef.current) return;
    resumedExplainRef.current = true;
    if (flowRef.current.phase !== "await_explain" || submittingRef.current) return;
    submittingRef.current = true;
    void (async () => {
      try {
        const revealed = await runExplain(flowRef.current, caseIdRef.current);
        captureProductEvent(JOURNEY_EVENTS.shamanOptionsShown, {
          phase: revealed.phase,
          dispute_kind: revealed.disputeKind || revealed.answers.disputeKind || null,
          resumed: true,
        });
      } finally {
        submittingRef.current = false;
        const pending = pendingPromptRef.current;
        pendingPromptRef.current = null;
        if (pending) onSubmit(pending);
      }
    })();
  }, [hydrated, loading, runExplain, onSubmit]);

  const quickReplies = quickRepliesForPhase(flow);
  const latestChecklist = [...flow.messages]
    .reverse()
    .find((m) => m.role === "shaman" && m.checklist && m.checklist.length > 0)?.checklist;
  const hasResults = Boolean(flow.actionPlan);
  /** User has sent at least one message: hide suggested topics on mobile so the composer stays clear. */
  const conversationStarted = flow.messages.some((m) => m.role === "you");
  /** Mobile mid-chat stays messages + input only; panels wait until a plan exists. */
  const showThreadExtras = hasResults;
  const collectedSources = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ title: string; url: string }> = [];
    for (const m of flow.messages) {
      if (m.role !== "shaman" || !m.sources?.length) continue;
      for (const s of m.sources) {
        const key = s.url || s.title;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(s);
      }
    }
    return out;
  }, [flow.messages]);

  const renderHistoryPanel = () => (
    <ChatHistoryPanel
      chats={chatList}
      activeChatId={flow.chatId || null}
      loading={chatListLoading || Boolean(openingChatId)}
      signedIn={signedIn}
      onSelect={(id) => void openPreviousChat(id)}
      onNewChat={restartChat}
      onDelete={(id) => void deleteChatById(id)}
      onSignIn={() => openAuth("login")}
    />
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Fixed colour fields sit at document level styles (globals.css). Keep outside
          overflow clipping so production always paints the Rothko backdrop. */}
      <RothkoField
        pulseKey={rothkoPulse}
        researching={researching}
        highlightMessages
        highlightInput
      />

      <div className="relative z-10 flex min-h-0 w-full flex-1">
        <aside
          className="hidden w-[17.5rem] shrink-0 flex-col border-r border-white/25 bg-background/35 backdrop-blur-[2px] md:flex lg:w-72"
          aria-label="Previous chats"
        >
          {renderHistoryPanel()}
        </aside>

        <div className="mx-auto flex min-h-0 min-w-0 w-full max-w-3xl flex-1 flex-col px-0 md:px-4 md:py-3">
        {/* Desktop title band. Mobile: slim bar + history + overflow menu. */}
        <header className="relative hidden shrink-0 px-1 pb-2 text-center md:block">
          <p className="font-serif text-xs font-medium tracking-wide text-primary drop-shadow-sm">
            Legal Shaman
          </p>
          <h1 className="font-serif text-3xl font-bold text-foreground drop-shadow-sm">
            Ask the Shaman
          </h1>
          {canRestart ? (
            <button
              type="button"
              onClick={restartChat}
              className="absolute right-0 top-2 rounded-lg border border-white/40 bg-background/40 px-3 py-1 text-xs font-medium text-foreground/80 backdrop-blur-sm hover:bg-background/70 hover:text-foreground"
            >
              New chat
            </button>
          ) : null}
        </header>

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/20 px-3 py-2 md:hidden">
          <h1 className="min-w-0 truncate font-serif text-lg font-bold text-foreground">
            Ask the Shaman
          </h1>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous chats"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 bg-background/70 text-foreground shadow-sm"
            >
              <History className="h-5 w-5" aria-hidden />
            </button>
            {canRestart || (signedIn && flow.chatId) ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Chat options"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/40 bg-background/70 text-foreground shadow-sm"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[11rem]">
                  {canRestart ? (
                    <DropdownMenuItem onSelect={() => restartChat()}>New chat</DropdownMenuItem>
                  ) : null}
                  {signedIn && flow.chatId ? (
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => void deleteThisChat()}
                    >
                      Delete this chat
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>

        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetContent side="left" className="w-[min(20rem,92vw)] p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Previous chats</SheetTitle>
            </SheetHeader>
            {renderHistoryPanel()}
          </SheetContent>
        </Sheet>

        {/* Full-height chat surface: fills the viewport below the site header */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background/70 backdrop-blur-[2px] md:rounded-[1.75rem] md:border md:border-white/35 md:bg-background/25 md:shadow-[0_12px_40px_rgba(20,30,20,0.12)] pb-[env(safe-area-inset-bottom,0px)]">
          <div
            ref={scrollContainerRef}
            onScroll={handleThreadScroll}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 md:px-4 md:py-4"
          >
            <div className="space-y-3 pb-6">
              {flow.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "you" ? "justify-end" : "justify-start"}`}
                >
                  <div className="flex min-w-0 max-w-[100%] flex-col gap-1.5 md:max-w-[92%]">
                    <div
                      className={`overflow-hidden break-words whitespace-pre-wrap rounded-2xl px-3.5 py-3 text-sm leading-relaxed shadow-sm [overflow-wrap:anywhere] md:px-4 md:text-[0.95rem] ${
                        m.role === "you"
                          ? "bg-primary/95 text-primary-foreground"
                          : "border border-white/40 bg-background/95 text-foreground backdrop-blur-sm"
                      }`}
                    >
                      <ChatText text={m.text} isYou={m.role === "you"} />
                    </div>
                    {/* Desktop: sources under each answer. Mobile: only once results exist (see end block). */}
                    {m.role === "shaman" && m.sources && m.sources.length > 0 ? (
                      <div className="hidden rounded-xl border border-border/70 bg-card px-3 py-2.5 text-xs leading-snug text-foreground shadow-sm md:block">
                        <span className="font-semibold text-foreground">Sources: </span>
                        {m.sources.map((source, i) => (
                          <span key={i}>
                            {i > 0 && ", "}
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-teal-800 underline decoration-teal-700/50 underline-offset-2 hover:decoration-teal-800 dark:text-teal-300"
                            >
                              {source.title}
                            </a>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
              {researching ? (
                <div className="flex justify-start" aria-live="polite" aria-busy="true">
                  <div className="inline-flex max-w-[100%] items-center gap-3 rounded-2xl border border-white/40 bg-background/85 px-4 py-3 text-sm text-foreground shadow-sm backdrop-blur-sm md:max-w-[92%]">
                    <span className="ls-research-hourglass" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                        <path
                          d="M6 3h12M6 21h12M8 3v3.2c0 1.5.7 2.9 1.9 3.8L12 12l-2.1 2c-1.2.9-1.9 2.3-1.9 3.8V21M16 3v3.2c0 1.5-.7 2.9-1.9 3.8L12 12l2.1 2c1.2.9 1.9 2.3 1.9 3.8V21"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M9.2 6.5h5.6M9.2 17.5h5.6"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          opacity="0.55"
                        />
                      </svg>
                    </span>
                    <span className="leading-snug">
                      <span className="font-medium text-foreground">Researching</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Checking official guidance now…
                      </span>
                    </span>
                  </div>
                </div>
              ) : typing ? (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-white/40 bg-background/65 px-4 py-2.5 text-sm text-muted-foreground shadow-sm backdrop-blur-sm">
                    <span className="inline-flex gap-1">
                      <span className="animate-pulse">●</span>
                      <span className="animate-pulse [animation-delay:150ms]">●</span>
                      <span className="animate-pulse [animation-delay:300ms]">●</span>
                    </span>
                  </div>
                </div>
              ) : null}

              {/* Desktop: facts while chatting. Mobile: only with end results. */}
              {advocateMode && flow.answers.caseFacts ? (
                <div className={showThreadExtras ? undefined : "hidden md:block"}>
                  <CaseFactsPanel facts={extractFactsFromState(flow)} />
                </div>
              ) : null}

              {flow.actionPlan ? (
                <div className="space-y-3 rounded-2xl border border-white/35 bg-background/90 p-3 shadow-sm backdrop-blur-sm md:bg-background/75 md:p-2">
                  <p className="px-1 font-serif text-lg font-semibold text-foreground md:hidden">
                    Your results
                  </p>
                  {collectedSources.length > 0 ? (
                    <div className="rounded-xl border border-border/70 bg-card px-3 py-2.5 text-xs leading-snug text-foreground shadow-sm md:hidden">
                      <span className="font-semibold text-foreground">Sources: </span>
                      {collectedSources.map((source, i) => (
                        <span key={source.url || source.title}>
                          {i > 0 && ", "}
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-teal-800 underline decoration-teal-700/50 underline-offset-2 hover:decoration-teal-800 dark:text-teal-300"
                          >
                            {source.title}
                          </a>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <ActionPlanView
                    plan={{
                      ...flow.actionPlan,
                      freeServices:
                        flow.actionPlan.freeServices?.length
                          ? flow.actionPlan.freeServices
                          : freeServicesForKind(
                              flow.disputeKind || flow.answers.disputeKind || null,
                              flow.answers.disputeStory || flow.summary,
                              nationFromAnswers(flow.answers),
                            ),
                    }}
                    title="Your checklist and free services"
                    kind={flow.disputeKind || flow.answers.disputeKind || null}
                    story={flow.answers.disputeStory || flow.summary || flow.title}
                    preferFreeOpen
                    compact
                    advocateChecklist={latestChecklist}
                    onAskStep={(q) => onSubmit(q)}
                    brief={{
                      title: flow.title || "Your situation",
                      summary: flow.summary || flow.answers.disputeStory || null,
                      matterType: flow.disputeKind || flow.answers.disputeKind || null,
                      fundingPreference: flow.fundingPreference,
                      profileAnswers: flow.answers,
                      actionPlan: flow.actionPlan,
                      generatedAt: new Date().toISOString(),
                    }}
                    onPlanPatch={(patch) => {
                      setFlow((prev) => {
                        if (!prev.actionPlan) return prev;
                        const next = {
                          ...prev,
                          actionPlan: { ...prev.actionPlan, ...patch },
                          answers: {
                            ...prev.answers,
                            solicitorMatchMode:
                              patch.solicitorMatchMode ?? prev.answers.solicitorMatchMode,
                            solicitorLocation:
                              patch.solicitorLocation === undefined
                                ? prev.answers.solicitorLocation
                                : patch.solicitorLocation || undefined,
                          },
                        };
                        saveFlowResume(next, caseIdRef.current);
                        return next;
                      });
                    }}
                  />
                  <div className="mt-3 flex flex-wrap justify-center gap-3 pb-2">
                    <button
                      type="button"
                      onClick={openResults}
                      className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 sm:text-sm"
                    >
                      {signedIn ? "Open full results page" : "Sign in to save full results"}
                    </button>
                    {signedIn ? (
                      <Link
                        href="/my-case"
                        className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-background/60 px-4 text-xs font-medium text-foreground sm:text-sm"
                      >
                        Your case
                      </Link>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {hasNewBelow ? (
            <button
              type="button"
              onClick={() => scrollThreadToBottom("smooth")}
              className="absolute bottom-28 left-1/2 z-20 -translate-x-1/2 rounded-full border border-primary/30 bg-background/95 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-md backdrop-blur-sm hover:bg-primary hover:text-primary-foreground md:bottom-36"
            >
              Jump to latest ↓
            </button>
          ) : null}

          {/* Pinned bottom dock: quick options + composer */}
          <div className="shrink-0 border-t border-white/35 bg-background/85 px-3 py-2 backdrop-blur-md md:bg-background/65 md:px-4 md:py-3">
            {composerGate === "signin" ? (
              <div className="space-y-2 py-1 text-center">
                {prefillQuery ? (
                  <div className="mx-auto max-w-xl rounded-xl border border-gold/30 bg-background/80 px-3 py-2 text-left">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-gold">
                      Your question from the guide
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-foreground">{prefillQuery}</p>
                  </div>
                ) : null}
                <p className="text-sm text-foreground/85">{CHAT_SIGNIN_REASON}</p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAuth("case")}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    Create free account
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth("login")}
                    className="rounded-xl border border-border bg-background/80 px-4 py-2 text-sm font-medium text-foreground hover:border-primary/40"
                  >
                    Sign in
                  </button>
                </div>
              </div>
            ) : composerGate === "consent" ? (
              <div className="space-y-2 py-1">
                <ChatDisclosure accepted={consentTicked} onAcceptedChange={setConsentTicked} idPrefix="shell" />
                {consentError ? <p className="text-center text-xs text-destructive">{consentError}</p> : null}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => void acceptConsent()}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    Continue
                  </button>
                </div>
              </div>
            ) : (
            <>
            {!researching ? (
              <div
                className={`mb-2 flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] md:flex-wrap [&::-webkit-scrollbar]:hidden ${conversationStarted ? "hidden md:flex" : ""}`}
                role="group"
                aria-label="Quick reply options"
              >
                {quickReplies.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onSubmit(opt.value)}
                    className="shrink-0 rounded-full border border-primary/35 bg-background/90 px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition hover:border-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setCustomPlaceholder(quickReplies.otherPlaceholder);
                    setFocusSignal((n) => n + 1);
                  }}
                  className="shrink-0 rounded-full border border-border/80 bg-background/65 px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
                >
                  {quickReplies.otherLabel}
                </button>
              </div>
            ) : null}

            <ThirdEyeInput
              onSubmit={onSubmit}
              useAdvocateMode={advocateMode}
              placeholder={customPlaceholder || shamanPromptForPhase(flow)}
              initialValue={prefillQuery}
              focusSignal={focusSignal}
            />
            </>
            )}
            {status ? (
              <p className="mt-1.5 text-center text-xs text-foreground/75">
                {researching ? (
                  <span className="inline-flex items-center justify-center gap-1.5">
                    <span className="ls-research-hourglass ls-research-hourglass--sm" aria-hidden="true">
                      ⌛
                    </span>
                    {status}
                  </span>
                ) : (
                  status
                )}
              </p>
            ) : null}
            <p className="mt-1.5 hidden text-center text-[11px] text-foreground/65 md:block">
              Signposting and access to justice tool, not a solicitor or legal advice.
            </p>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
