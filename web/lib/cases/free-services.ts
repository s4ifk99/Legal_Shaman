import type { DisputeKind } from "@/lib/cases/dispute-context";
import { isSolicitorComplaintStory } from "@/lib/cases/solicitor-complaint";
import { WILL_NOUN_RE } from "@/lib/cases/advisor-rules";
import {
  filterByNation,
  orderForNation,
  type NationCoverage,
} from "@/lib/cases/nation";
import {
  detectGuideNation,
  guideServicesFor,
  type UkGuideNation,
} from "@/lib/cases/pro-bono-guide-knowledge";
import {
  filterServicesForUnderstanding,
  understandMatter,
  type MatterUnderstanding,
} from "@/lib/cases/understand-matter";
import { matchFreeServices } from "@/lib/coherence/matchFreeServices";
import type { MatterType, SessionState } from "@/lib/coherence/types";

export type FreeServiceLead = {
  id: string;
  name: string;
  blurb: string;
  /** Optional public site — shown as named door, not a bare dump of links. */
  url?: string;
  phone?: string;
  /**
   * Nations this service can help (see lib/cases/nation.ts). Omitted = decided by
   * the legacy name/URL rules, else UK-wide.
   */
  nations?: NationCoverage;
  /** Structured directory topics when known (guide / index). */
  topics?: string[];
  /** Structured eligibility text when known. */
  eligibility?: string;
};

/** Max free-advice doors per matter. */
export const FREE_SERVICES_LIMIT = 10;
/** Guide / directory doors considered per matter (deeper pool; remit filters trim). */
export const FREE_SERVICES_GUIDE_LIMIT = 14;
/** Slots reserved for the dialable free-services index. */
export const FREE_SERVICES_INDEX_RESERVED = 4;

const WILLS_PROBATE_TERMS_RE =
  /\b(?:probate|executor|beneficiary|intestacy|inheritance|estate\s+dispute|caveat|letters?\s+of\s+administration)\b/i;
const WILLS_PROBATE_STORY_RE = {
  test: (story: string) => WILL_NOUN_RE.test(story) || WILLS_PROBATE_TERMS_RE.test(story),
};

export function isWillsProbateStory(story?: string | null): boolean {
  return Boolean(story && WILLS_PROBATE_STORY_RE.test(story));
}

/**
 * Drop remits that do not fit a wills / probate story: company insolvency schemes,
 * and youth / child-only immigration doors. Match on role and audience, not brand names.
 */
export function filterOffTopicProbateServices(
  leads: FreeServiceLead[],
  story?: string | null,
): FreeServiceLead[] {
  if (!isWillsProbateStory(story)) return leads;
  return leads.filter((s) => {
    const hay = `${s.id || ""} ${s.name || ""} ${s.blurb || ""} ${s.url || ""} ${s.eligibility || ""}`.toLowerCase();
    if (/\b(insolvency|company rescue|company voluntary arrangement|liquidation)\b/.test(hay)) {
      return false;
    }
    // Child / youth immigration remits are the wrong audience for adult estate disputes.
    if (
      /\b(kids?|children|young people|youth)\b/.test(hay) &&
      /\b(immigration|asylum|visa|refuge|defense|defence)\b/.test(hay) &&
      !/\b(will|probate|estate|inherit)\b/.test(hay)
    ) {
      return false;
    }
    return true;
  });
}

function freeServiceDedupeKey(s: FreeServiceLead): string {
  const host = (s.url || "")
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/.*$/, "");
  if (host) return `host:${host}`;
  return (s.id || s.name || "").toLowerCase();
}

export function mergeFreeServiceLeads(
  primary: FreeServiceLead[],
  extra: FreeServiceLead[],
  limit = 8,
): FreeServiceLead[] {
  const out: FreeServiceLead[] = [];
  const seen = new Set<string>();
  for (const s of [...primary, ...extra]) {
    const key = freeServiceDedupeKey(s);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

function matterFromUnderstanding(
  kind: DisputeKind | null | undefined,
  understood: MatterUnderstanding,
): MatterType {
  if (understood.caseArea === "immigration") return "immigration";
  if (understood.caseArea === "family" || understood.disputeKind === "divorce") return "family";
  if (understood.caseArea === "housing" || understood.disputeKind === "housing") return "housing";
  if (understood.caseArea === "employment" || understood.disputeKind === "employment") return "employment";
  if (understood.caseArea === "debt" || understood.disputeKind === "debt") return "debt";
  if (understood.caseArea === "consumer" || understood.disputeKind === "consumer") return "consumer";
  if (understood.caseArea === "benefits" || understood.disputeKind === "benefits") return "other";
  if (understood.disputeKind === "neighbour") return "other";
  switch (kind) {
    case "divorce":
      return "family";
    case "housing":
      return "housing";
    case "employment":
      return "employment";
    case "debt":
      return "debt";
    case "consumer":
      return "consumer";
    case "benefits":
      return "other";
    case "neighbour":
      return "other";
    default:
      return "other";
  }
}

/** Build a coherence session from the advisor's matter read (not a hand-picked service list). */
function sessionFromUnderstanding(
  kind: DisputeKind | null | undefined,
  story: string,
  understood: MatterUnderstanding,
): SessionState {
  const solicitor = isSolicitorComplaintStory(story);
  const matterType = matterFromUnderstanding(kind, understood);
  const parking =
    understood.caseArea === "consumer" &&
    /parking|clamp|pcn|penalty charge|private land/i.test(understood.subtype || understood.normalisedStory);

  const authorityAnswers: string[] = [];
  if (solicitor) authorityAnswers.push("topic:sra_legal_ombudsman");
  if (understood.disputeKind === "benefits" || understood.caseArea === "benefits") {
    authorityAnswers.push("topic:benefits_council_tax");
  }
  if (understood.disputeKind === "neighbour") {
    authorityAnswers.push("topic:neighbour_boundary_trees");
  }
  if (understood.caseArea === "immigration") {
    authorityAnswers.push("topic:immigration_visas");
  }
  if (parking) {
    authorityAnswers.push("topic:motoring_parking_rta");
  }
  if (understood.signals.landlordType === "social") {
    authorityAnswers.push("topic:housing_landlord_tenant");
  }

  return {
    rawInputs: [story],
    events: [],
    whatHappened: story,
    howCaused: "",
    goal: understood.goal || story.slice(0, 120),
    parties: [],
    documents: [],
    matterType,
    jurisdiction: "england_wales",
    locationHint: "",
    mode: "pathfinder",
    searchMode: "focused",
    penumbraAcknowledged: false,
    softFlags: solicitor ? ["solicitor_complaint"] : [],
    safetyRisk: false,
    answeredPromptIds: [],
    taxonomySlug: solicitor ? "solicitor_complaint" : parking ? "parking_pcn" : null,
    authorityAnswers,
  } as SessionState;
}

function indexLeadsForMatter(
  kind: DisputeKind | null | undefined,
  story: string,
  understood: MatterUnderstanding,
  limit: number,
): FreeServiceLead[] {
  try {
    return matchFreeServices(sessionFromUnderstanding(kind, story, understood), limit).map((hit) => ({
      id: hit.id,
      name: hit.title,
      blurb: hit.blurb.replace(/\s+/g, " ").trim().slice(0, 280),
      url: hit.url,
      phone: hit.phone,
      topics: hit.topicKeys,
    }));
  } catch (err) {
    console.warn(
      "[free-services] directory index match failed:",
      err instanceof Error ? err.message : err,
    );
    return [];
  }
}

/** Topic label for Citizens Advice presentation (match context, not a curated shortlist). */
function citizensAdviceTopicSuffix(
  kind: DisputeKind | null | undefined,
  understood: MatterUnderstanding,
): string | null {
  if (understood.caseArea === "immigration") return "immigration";
  const k = kind && kind !== "general" ? kind : understood.disputeKind;
  switch (k) {
    case "housing":
      return "housing";
    case "benefits":
      return "benefits";
    case "debt":
      return "debt and money";
    case "employment":
      return "work";
    case "consumer":
      return /parking|clamp|pcn/i.test(understood.subtype || "") ? "parking and motoring" : "consumer";
    case "divorce":
      return "family";
    default:
      if (isWillsProbateStory(understood.normalisedStory)) return "wills and probate";
      return null;
  }
}

function presentDirectoryLead(
  lead: FreeServiceLead,
  kind: DisputeKind | null | undefined,
  understood: MatterUnderstanding,
): FreeServiceLead {
  const suffix = citizensAdviceTopicSuffix(kind, understood);
  if (!suffix) return lead;
  const name = (lead.name || "").trim();
  // Plain CAB / Adviceline titles get a topic suffix so Who can help reads like an adviser.
  if (/^citizens advice(?:\s+adviceline)?(?:\s*\([^)]+\))?$/i.test(name)) {
    return { ...lead, name: `Citizens Advice — ${suffix}` };
  }
  return lead;
}

/**
 * Free-advice doors for this matter from the tagged directories (Pro Bono guides +
 * freeServicesIndex), ranked by specific-problem fit, nation coverage, eligibility,
 * and the advisor's matter understanding. No hand-picked per-topic shortlists.
 *
 * Eligibility gates (e.g. Housing Ombudsman only once social landlord is known)
 * still run through filterServicesForUnderstanding.
 */
export function freeServicesForKind(
  kind: DisputeKind | null | undefined,
  story?: string | null,
  nationHint?: UkGuideNation | null,
): FreeServiceLead[] {
  const nation: UkGuideNation =
    nationHint && nationHint !== "unknown" ? nationHint : detectGuideNation(story || "");
  const known = nation !== "unknown" ? nation : null;
  const text = story || "";
  const understood = understandMatter(text);
  // Prefer understanding over a stale/general kind when the story is clear.
  const effectiveKind =
    kind && kind !== "general"
      ? kind
      : understood.disputeKind !== "general"
        ? understood.disputeKind
        : kind;

  // Tagged guide directory: area + subtype + nation + eligibility (no name exclusions).
  const fromGuides = filterOffTopicProbateServices(
    guideServicesFor(effectiveKind, nation, FREE_SERVICES_GUIDE_LIMIT, text, understood),
    text,
  );
  // Dialable free-services index: scored by matter type, topic keys, and story tokens.
  const fromIndex = filterOffTopicProbateServices(
    indexLeadsForMatter(effectiveKind, text, understood, FREE_SERVICES_INDEX_RESERVED + 2),
    text,
  );

  // Merge with a higher ceiling first so remit filters can drop weak doors without
  // host-dedupe erasing a better same-org alternative (e.g. CA benefits vs Help to Claim).
  const mergeCap = FREE_SERVICES_LIMIT * 2;
  let merged: FreeServiceLead[];
  if (known && known !== "england") {
    merged = mergeFreeServiceLeads(fromGuides, fromIndex, mergeCap);
  } else {
    const preferIndexFirst =
      understood.caseArea === "immigration" ||
      /parking|clamp|pcn|penalty charge/i.test(understood.subtype || understood.normalisedStory);
    const guideHead = fromGuides.slice(0, FREE_SERVICES_LIMIT);
    if (preferIndexFirst) {
      merged = mergeFreeServiceLeads(
        mergeFreeServiceLeads(fromIndex, guideHead, mergeCap),
        fromGuides.slice(guideHead.length),
        mergeCap,
      );
    } else {
      merged = mergeFreeServiceLeads(
        mergeFreeServiceLeads(guideHead, fromIndex, mergeCap),
        fromGuides.slice(guideHead.length),
        mergeCap,
      );
    }
  }

  merged = orderForNation(filterByNation(merged, known), known);
  merged = filterOffTopicProbateServices(merged, text);
  merged = merged.map((s) => presentDirectoryLead(s, effectiveKind, understood));
  // Eligibility / remit / nation fit before the final host collapse and limit.
  merged = filterServicesForUnderstanding(merged, understood, known);
  return mergeFreeServiceLeads(merged, [], FREE_SERVICES_LIMIT);
}
