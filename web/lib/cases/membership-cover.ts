/**
 * Membership and cover routes for Ask the Shaman.
 *
 * Surfaces trade union / professional-body help, legal expenses insurance, and
 * bank / credit-card / employer legal helplines when they could plausibly help
 * the user's situation. Gating is by dispute kind + story signals (triage), not
 * by hardcoded organisation names or per-topic service lists.
 */
import type { DisputeKind } from "@/lib/cases/dispute-context";
import type { FreeServiceLead } from "@/lib/cases/free-services";
import { ALL_NATIONS, GREAT_BRITAIN } from "@/lib/cases/nation";

/** Criminal / custody situations where duty solicitor routes dominate. */
const CRIMINAL_EMERGENCY_RE =
  /\b(arrest(?:ed|ing)?|in\s+custody|police\s+station|duty\s+solicitor|charged\s+with|remand(?:ed)?|bail\s+conditions|caution(?:ed)?\s+by\s+police)\b/i;

/** Immigration / asylum as the primary problem (not work-sponsorship). */
const IMMIGRATION_PRIMARY_RE =
  /\b(asylum|refugee|visa\s+(?:refus|denied|appeal)|deport(?:ation|ed)?|leave\s+to\s+remain|indefinite\s+leave|home\s+office\s+decision|settled\s+status|brp)\b/i;

const WORK_SPONSORSHIP_RE =
  /\b(sponsor(?:ed|ship)?|employer|job|work\s+visa|skilled\s+worker)\b/i;

/** Immediate safety / refuge situations — membership cover is not the first door. */
const SAFETY_EMERGENCY_RE =
  /\b((?:flee|leaving)\s+(?:tonight|now|today)|in\s+(?:immediate\s+)?danger|need\s+(?:a\s+)?refuge|emergency\s+protection)\b/i;

const CIVIL_KINDS = new Set<DisputeKind>([
  "employment",
  "housing",
  "consumer",
  "debt",
  "neighbour",
  "divorce",
  "benefits",
  "general",
]);

/** Civil story cues when kind is thin (PI, education, motoring, etc.). */
const CIVIL_COVER_STORY_RE =
  /\b(disrepair|landlord|tenant|deposit|evict|refund|faulty|trader|car\s+finance|motoring|parking|pcn|injury|accident|negligence|ehcp|school\s+exclusion|neighbour|boundary|debt|bailiff|divorce|child\s+arrangements?|employment|dismiss|wages?|job\s+offer|tribunal)\b/i;

export type MembershipCoverInput = {
  kind?: DisputeKind | null;
  story?: string | null;
  /** Optional coarse area from case facts (employment, housing, immigration, …). */
  area?: string | null;
};

/**
 * True when union / professional-body, legal expenses, or bank/employer
 * helplines could plausibly help — and false when they should be skipped.
 */
export function membershipCoverRelevant(input: MembershipCoverInput): boolean {
  const story = (input.story || "").trim();
  const kind = input.kind || null;
  const area = (input.area || "").toLowerCase();

  if (CRIMINAL_EMERGENCY_RE.test(story) || area === "crime" || area === "criminal") {
    return false;
  }
  if (SAFETY_EMERGENCY_RE.test(story)) {
    return false;
  }
  if (
    (area === "immigration" || IMMIGRATION_PRIMARY_RE.test(story)) &&
    !WORK_SPONSORSHIP_RE.test(story) &&
    kind !== "employment"
  ) {
    return false;
  }

  if (kind && CIVIL_KINDS.has(kind)) return true;
  if (area && ["employment", "housing", "consumer", "debt", "family", "benefits"].includes(area)) {
    return true;
  }
  if (story && CIVIL_COVER_STORY_RE.test(story)) return true;
  return false;
}

/** Generic membership / cover doors (no named sector bodies). */
export function membershipCoverServices(): FreeServiceLead[] {
  return [
    {
      id: "union-or-professional-body",
      name: "Trade union or professional body",
      blurb:
        "Many unions and sector bodies give members free legal help on work and some civil problems. Check whether you are a member (or can join) and what cover they offer for your role or situation.",
      url: "https://www.gov.uk/join-trade-union",
      nations: GREAT_BRITAIN,
    },
    {
      id: "legal-expenses-insurance",
      name: "Legal expenses insurance (home, car, or other policy)",
      blurb:
        "Before-the-event legal expenses on home, car, travel, or similar policies may pay for advice or representation. Check the policy wording and call the insurer helpline before paying privately.",
      url: "https://www.gov.uk/legal-aid/legal-expenses-insurance",
      nations: ALL_NATIONS,
    },
    {
      id: "bank-or-employer-legal-helpline",
      name: "Bank, credit-card, or employer legal helpline",
      blurb:
        "Some current accounts, credit cards, and workplace benefits include a free legal helpline or referral. Check your bank app, card benefits pack, or HR / employee assistance scheme.",
      nations: ALL_NATIONS,
    },
  ];
}

/**
 * Merge membership/cover doors into curated leads when triage says they fit.
 * Inserts near the front so they are not crowded out by guide fillers.
 */
export function withMembershipCoverDoors(
  leads: FreeServiceLead[],
  input: MembershipCoverInput,
  limit: number,
): FreeServiceLead[] {
  if (!membershipCoverRelevant(input)) return leads.slice(0, limit);
  const cover = membershipCoverServices();
  const out: FreeServiceLead[] = [];
  const seen = new Set<string>();
  for (const s of [...cover, ...leads]) {
    const key = (s.url || s.id || s.name).toLowerCase().replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

/** Short prompt line for the advisor when cover routes apply. */
export function membershipCoverPromptHint(input: MembershipCoverInput): string | null {
  if (!membershipCoverRelevant(input)) return null;
  return [
    "Membership and cover routes (include when relevant to this situation):",
    "ask about trade union or professional/sector-body membership and what legal help it offers;",
    "check legal expenses insurance on home, car, travel, or similar policies;",
    "check bank, credit-card, or employer/employee-assistance legal helplines.",
    "If the user's occupation or sector is clear from the story, name the UK body members in that role often check (as a membership check only, not advice).",
    "Skip these routes when they would not help (for example criminal custody emergencies or pure immigration/asylum).",
  ].join(" ");
}
