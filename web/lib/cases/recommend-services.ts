import "server-only";

import type { DisputeKind } from "@/lib/cases/dispute-context";
import {
  filterOffTopicProbateServices,
  freeServicesForKind,
  FREE_SERVICES_LIMIT,
  mergeFreeServiceLeads,
  type FreeServiceLead,
} from "@/lib/cases/free-services";
import {
  filterServicesForUnderstanding,
  understandMatter,
} from "@/lib/cases/understand-matter";
import {
  isSolicitorComplaintStory,
  solicitorComplaintSearchQuery,
} from "@/lib/cases/solicitor-complaint";
import {
  filterByNation,
  nationNotice,
  NATION_NAMES,
  orderForNation,
  resolveNation,
  type Nation,
  type NationNotice,
} from "@/lib/cases/nation";
import { matchFreeServices } from "@/lib/coherence/matchFreeServices";
import type { MatterType, SessionState } from "@/lib/coherence/types";
import { exaPenumbraConfigured, searchExaForPenumbra, type ExaSearchHit } from "@/lib/penumbra/exaSearch";
import {
  penumbraLiveExaEnabled,
  penumbraOfflineExaEnabled,
  searchOfflineExaIndexForPenumbra,
} from "@/lib/penumbra/offlineExaIndex";
import {
  buildExaHitsCacheKey,
  getPenumbraExaHitsCache,
  putPenumbraExaHitsCache,
} from "@/lib/penumbra/researchCache";

function matterFromKind(kind: DisputeKind | null): MatterType {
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
    default:
      return "other";
  }
}

/** Shared cache archetype — many users with the same problem type reuse one Exa fill. */
export function servicesArchetype(kind: DisputeKind | null, story: string): string {
  if (isSolicitorComplaintStory(story)) return "solicitor_complaint";
  return kind || "general";
}

function sessionFromStory(kind: DisputeKind | null, story: string): SessionState {
  const solicitor = isSolicitorComplaintStory(story);
  const understood = understandMatter(story);
  const parking =
    understood.caseArea === "consumer" &&
    /parking|clamp|pcn|penalty charge|private land/i.test(understood.subtype || understood.normalisedStory);
  let matterType = matterFromKind(kind);
  if (understood.caseArea === "immigration") matterType = "immigration";
  else if (understood.caseArea === "family" || understood.disputeKind === "divorce") matterType = "family";
  const authorityAnswers: string[] = [];
  if (solicitor) authorityAnswers.push("topic:sra_legal_ombudsman");
  if (understood.caseArea === "immigration") authorityAnswers.push("topic:immigration_visas");
  if (parking) authorityAnswers.push("topic:motoring_parking_rta");
  if (understood.disputeKind === "benefits" || understood.caseArea === "benefits") {
    authorityAnswers.push("topic:benefits_council_tax");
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

function hitToLead(hit: {
  id: string;
  title: string;
  blurb: string;
  url?: string;
  phone?: string;
}): FreeServiceLead {
  return {
    id: hit.id,
    name: hit.title,
    blurb: hit.blurb.replace(/\s+/g, " ").trim().slice(0, 280),
    url: hit.url,
    phone: hit.phone,
  };
}

function exaHitToLead(hit: ExaSearchHit): FreeServiceLead | null {
  const title = hit.title.trim();
  const url = hit.url.trim();
  if (!title || !url.startsWith("https://")) return null;
  const host = url.toLowerCase();
  const useful =
    /legalombudsman\.org\.uk|sra\.org\.uk|gov\.uk|lawsociety\.org\.uk|citizensadvice\.org\.uk|lawcentres\.org\.uk|advicenow\.org\.uk|shelter\.org\.uk|acas\.org\.uk|stepchange\.org|nationaldebtline\.org/.test(
      host,
    );
  if (!useful) return null;
  return {
    id: hit.id,
    name: title.slice(0, 120),
    blurb: hit.excerpt.replace(/\s+/g, " ").trim().slice(0, 280),
    url,
  };
}

/**
 * The search index and Exa are England & Wales feeds with no nation tags. For Scotland and
 * Northern Ireland only keep their results when we positively know they cover the nation.
 */
function untaggedFeedsAreStrict(nation: Nation | null): boolean {
  return nation === "scotland" || nation === "northern_ireland";
}

function searchQueryFor(kind: DisputeKind | null, story: string, nation: Nation | null): string {
  if (isSolicitorComplaintStory(story)) return solicitorComplaintSearchQuery(story);
  const kindBit =
    kind && kind !== "general" ? `${kind} dispute` : "civil legal problem";
  const place = nation ? NATION_NAMES[nation] : "England Wales";
  const ombudsman = !nation || nation === "england" || nation === "wales" ? "Legal Ombudsman " : "";
  return `${kindBit} ${place} free advice helpline who can help ${ombudsman}law centre ${story.slice(0, 160)}`;
}

export type RecommendServicesResult = {
  services: FreeServiceLead[];
  source:
    | "directory"
    | "directory+index"
    | "directory+index+offline"
    | "directory+index+cache"
    | "directory+index+exa";
  archetype: string;
  liveExa: boolean;
  /** The nation the services were chosen for (null = not known). */
  nation: Nation | null;
  /** Set for Scotland / Northern Ireland: our solicitor and legal aid directories do not apply. */
  notice: NationNotice | null;
};

export async function recommendServicesForMatter(input: {
  kind: DisputeKind | null;
  story: string;
  /** Nation the user told us or we stored on the case. Falls back to location, then the story. */
  nation?: Nation | string | null;
  /** Postcode or town the user gave, if any. */
  location?: string | null;
}): Promise<RecommendServicesResult> {
  const story = input.story.trim();
  const understood = understandMatter(story);
  const kind =
    input.kind && input.kind !== "general"
      ? input.kind
      : understood.disputeKind !== "general"
        ? understood.disputeKind
        : input.kind;
  const nation = resolveNation({ explicit: input.nation, location: input.location, story }).nation;
  const archetype = servicesArchetype(kind, story);
  // Directory match (tagged guides + freeServicesIndex), already nation + eligibility gated.
  const directory = freeServicesForKind(kind, story, nation);

  let indexed: FreeServiceLead[] = [];
  try {
    // Extra index pass with the same understanding-shaped session (fills gaps Exa may also cover).
    indexed = filterByNation(
      matchFreeServices(sessionFromStory(kind, story), 8).map(hitToLead),
      nation,
      { strict: untaggedFeedsAreStrict(nation) },
    );
  } catch (err) {
    console.warn(
      "[recommend-services] index match failed:",
      err instanceof Error ? err.message : err,
    );
  }

  const query = searchQueryFor(kind, story, nation);
  const matterSlug = archetype;
  // Nation is part of every cache key so a Scottish fill is never served to an English user.
  const nationKey = nation || "any";
  const cacheKey = buildExaHitsCacheKey(`case-recommend-v1|${nationKey}|${archetype}|${query.slice(0, 240)}`, matterSlug);

  let offlineHits: ExaSearchHit[] = [];
  if (penumbraOfflineExaEnabled() && story) {
    try {
      offlineHits = searchOfflineExaIndexForPenumbra(query, {
        matterSlug: kind === "divorce" ? "family" : kind || "other",
        limit: 8,
        story,
      }).hits;
    } catch (err) {
      console.warn(
        "[recommend-services] offline Exa index failed:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  let cachedHits: ExaSearchHit[] = [];
  try {
    const cached = await getPenumbraExaHitsCache(cacheKey);
    if (cached?.hits?.length) cachedHits = cached.hits;
  } catch {
    /* cache optional */
  }

  // Also try archetype-only key so one solicitor fill serves many wordings.
  if (!cachedHits.length) {
    try {
      const archetypeKey = buildExaHitsCacheKey(`case-recommend-v1|archetype|${nationKey}|${archetype}`, matterSlug);
      const cached = await getPenumbraExaHitsCache(archetypeKey);
      if (cached?.hits?.length) cachedHits = cached.hits;
    } catch {
      /* ignore */
    }
  }

  let liveHits: ExaSearchHit[] = [];
  const liveAllowed = exaPenumbraConfigured() && penumbraLiveExaEnabled();
  if (liveAllowed && story && !cachedHits.length) {
    try {
      const live = await searchExaForPenumbra(query, {
        numResults: 8,
        scope: "allowlist", // solicitor complaints now use allowlist (official domains only)
        timeoutMs: 20_000,
      });
      liveHits = live.hits;
      if (liveHits.length) {
        await putPenumbraExaHitsCache({
          cacheKey,
          query,
          matterSlug,
          hits: liveHits,
        });
        // Shared archetype bucket — next users skip live Exa.
        await putPenumbraExaHitsCache({
          cacheKey: buildExaHitsCacheKey(`case-recommend-v1|archetype|${nationKey}|${archetype}`, matterSlug),
          query: `archetype:${archetype}`,
          matterSlug,
          hits: liveHits,
        });
      }
      console.info(
        "[recommend-services]",
        JSON.stringify({
          event: "exa_live",
          archetype,
          hitCount: liveHits.length,
          nodeEnv: process.env.NODE_ENV,
        }),
      );
    } catch (err) {
      console.warn(
        "[recommend-services] Exa search failed:",
        err instanceof Error ? err.message : err,
      );
    }
  } else if (cachedHits.length) {
    console.info(
      "[recommend-services]",
      JSON.stringify({
        event: "exa_cache_hit",
        archetype,
        hitCount: cachedHits.length,
      }),
    );
  }

  const fromExaLayer = [...cachedHits, ...offlineHits, ...liveHits]
    .map(exaHitToLead)
    .filter((x): x is FreeServiceLead => Boolean(x));

  const exaLeads = filterByNation(fromExaLayer, nation, { strict: untaggedFeedsAreStrict(nation) });
  const services = filterServicesForUnderstanding(
    filterOffTopicProbateServices(
      orderForNation(
        filterByNation(mergeFreeServiceLeads(directory, [...indexed, ...exaLeads], FREE_SERVICES_LIMIT), nation),
        nation,
      ),
      story,
    ),
    understood,
    nation,
  );

  let source: RecommendServicesResult["source"] = "directory";
  if (liveHits.length) source = "directory+index+exa";
  else if (cachedHits.length) source = "directory+index+cache";
  else if (offlineHits.length) source = "directory+index+offline";
  else if (indexed.length) source = "directory+index";

  return {
    services,
    source,
    archetype,
    liveExa: liveHits.length > 0,
    nation,
    notice: nationNotice(nation),
  };
}
