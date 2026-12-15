/** Build a Case Manager shortlist from what the advisor already matched for the chat. */
import { freeServicesForKind } from "@/lib/cases/free-services";

export type ShortlistTier = "free" | "legal_aid" | "mediator" | "solicitor";

export type ShortlistItem = {
  providerRef: string;
  tier: ShortlistTier;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  reason: string;
  bookingMethod: "email" | "online_form" | "phone" | "walk_in" | "unknown";
};

type AnyRec = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

const TIER_ORDER: Record<ShortlistTier, number> = { free: 0, legal_aid: 1, mediator: 2, solicitor: 3 };

function bookingFor(email: string | null, phone: string | null, website: string | null): ShortlistItem["bookingMethod"] {
  if (email) return "email";
  if (website) return "online_form";
  if (phone) return "phone";
  return "unknown";
}

function fromLead(lead: AnyRec, tier: ShortlistTier, source: string, reason: string): ShortlistItem | null {
  const name = str(lead.name);
  if (!name) return null;
  const id = str(lead.id) || name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const email = str(lead.email);
  const phone = str(lead.phone);
  const website = str(lead.website) || str(lead.url);
  return {
    providerRef: source + ":" + id,
    tier,
    name,
    email,
    phone,
    website,
    reason: str(lead.matchReason) || str(lead.blurb) || reason,
    bookingMethod: bookingFor(email, phone, website),
  };
}

/** chat: the accounts Chat row (summary, state, area). */
export function buildShortlist(chat: { area?: string | null; summary?: unknown; state?: unknown }, limit = 6): ShortlistItem[] {
  const state = (chat.state && typeof chat.state === "object" ? chat.state : {}) as AnyRec;
  const plan = (state.actionPlan && typeof state.actionPlan === "object" ? state.actionPlan : {}) as AnyRec;
  const answers = (state.answers && typeof state.answers === "object" ? state.answers : {}) as AnyRec;
  const items: ShortlistItem[] = [];

  let free = Array.isArray(plan.freeServices) ? (plan.freeServices as AnyRec[]) : [];
  if (!free.length) {
    const kind = (str(state.disputeKind) || str(answers.disputeKind)) as Parameters<typeof freeServicesForKind>[0];
    const story = str(answers.disputeStory) || str(state.summary) || "";
    try {
      free = freeServicesForKind(kind ?? null, story) as unknown as AnyRec[];
    } catch {
      free = [];
    }
  }
  for (const f of free) {
    const it = fromLead(f, "free", "free", "Free advice service for this type of problem");
    if (it) items.push(it);
  }
  const solicitors = Array.isArray(plan.matchedSolicitors) ? (plan.matchedSolicitors as AnyRec[]) : [];
  for (const s of solicitors) {
    const legalAid = s.legalAid === true;
    const it = fromLead(s, legalAid ? "legal_aid" : "solicitor", "solicitor", legalAid ? "Solicitor that does legal aid work" : "Solicitor matched to your area and problem");
    if (it) items.push(it);
  }
  const mediators = Array.isArray(plan.matchedMediators) ? (plan.matchedMediators as AnyRec[]) : [];
  for (const m of mediators) {
    const it = fromLead(m, "mediator", "mediator", "Mediator matched to your problem");
    if (it) items.push(it);
  }

  const seen = new Set<string>();
  const unique = items.filter((i) => {
    const k = i.name.toLowerCase();
    if (seen.has(k) || seen.has(i.providerRef)) return false;
    seen.add(k);
    seen.add(i.providerRef);
    return true;
  });
  unique.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);

  // Always pair solicitors with free advice: keep at least one free service if there is one.
  const picked = unique.slice(0, limit);
  if (!picked.some((p) => p.tier === "free")) {
    const freeOne = unique.find((p) => p.tier === "free");
    if (freeOne) picked.splice(0, 0, freeOne);
  }
  return picked.slice(0, limit);
}

export function caseSummaryTextFromChat(chat: { title?: string | null; area?: string | null; summary?: unknown; state?: unknown }): { text: string; summary: unknown } {
  const state = (chat.state && typeof chat.state === "object" ? chat.state : {}) as AnyRec;
  const plan = (state.actionPlan && typeof state.actionPlan === "object" ? state.actionPlan : {}) as AnyRec;
  const summary = (chat.summary && typeof chat.summary === "object" ? chat.summary : plan.caseSummary) as AnyRec | null;
  if (summary && typeof summary === "object") {
    const lines: string[] = [];
    if (str(summary.headline)) lines.push("Headline: " + str(summary.headline));
    const cat = summary.category as AnyRec | undefined;
    if (cat && str(cat.area)) lines.push("Area: " + str(cat.area));
    if (Array.isArray(summary.keyFacts)) for (const f of summary.keyFacts.slice(0, 8)) if (str(f)) lines.push("- " + str(f));
    if (str(summary.userGoal)) lines.push("Stated goal: " + str(summary.userGoal));
    if (lines.length) return { text: lines.join("\n"), summary };
  }
  const fallback = str(state.summary) || str((state.answers as AnyRec | undefined)?.disputeStory) || chat.title || "Your situation";
  return { text: fallback.slice(0, 2000), summary: summary ?? null };
}
