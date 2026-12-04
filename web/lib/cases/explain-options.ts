import "server-only";

import { loadWiki, type WikiDomainId } from "@/lib/coherence/wiki";
import type { DisputeKind } from "@/lib/cases/dispute-context";
import {
  formatOptionsMessages,
  getProcessGuide,
  type ExplainedOption,
  type OptionExtraNote,
} from "@/lib/cases/process-guides";
import {
  penumbraLiveExaEnabled,
  penumbraOfflineExaEnabled,
  searchOfflineExaIndexForPenumbra,
} from "@/lib/penumbra/offlineExaIndex";
import { searchExaForPenumbra, exaPenumbraConfigured } from "@/lib/penumbra/exaSearch";
import {
  buildExaHitsCacheKey,
  getPenumbraExaHitsCache,
  putPenumbraExaHitsCache,
} from "@/lib/penumbra/researchCache";
import {
  isSolicitorComplaintStory,
  solicitorComplaintSearchQuery,
} from "@/lib/cases/solicitor-complaint";
import {
  directoriesCoverNation,
  nationNotice,
  nationNoticeMessages,
  NATION_NAMES,
  resolveNation,
  WALES_NOTE,
  type Nation,
  type NationNotice,
} from "@/lib/cases/nation";
import { runMeasuredSignpostLoop } from "@/lib/wiki/signpost-loop/run";
import type { AdmittedEvidence } from "@/lib/wiki/signpost-loop/types";

/** Turn measured-loop prose + admitted URLs into chat bursts for V3. */
function measuredLoopMessages(
  answer: string,
  admitted: AdmittedEvidence[],
): string[] {
  const parts = answer
    .split(/\n\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const messages = parts.length > 0 ? parts : [answer.trim()];
  const linked = admitted
    .filter((s) => s.url)
    .slice(0, 8)
    .map((s) => {
      const title = (s.title || "Source").replace(/\s+/g, " ").trim().slice(0, 48);
      return `[${title || "Source"}](${s.url})`;
    });
  if (linked.length) {
    messages.push(`Sources\n${linked.join("\n")}`);
  }
  messages.push("This is guidance to help you act — not legal advice.");
  return messages.filter(Boolean);
}

function wikiDomainFor(kind: DisputeKind): WikiDomainId {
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
      return "debt";
    default:
      return "family";
  }
}

function wikiQueryFor(kind: DisputeKind, story: string): string {
  switch (kind) {
    case "divorce":
      return "divorce separation children money property";
    case "housing":
      return "housing tenancy deposit eviction repairs";
    case "employment":
      return "employment dismissal wages tribunal acas";
    case "debt":
      return "debt advice repayment priority debts";
    case "consumer":
      return "consumer refund faulty goods services";
    case "neighbour":
      return "neighbour dispute noise boundary";
    case "benefits":
      return "universal credit benefits appeal mandatory reconsideration sanction";
    default:
      return story.slice(0, 120);
  }
}

function stripUrls(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function wikiExtras(kind: DisputeKind, story: string): Promise<OptionExtraNote[]> {
  try {
    const catalogue = await loadWiki(wikiDomainFor(kind));
    const q = `${story} ${wikiQueryFor(kind, story)}`.toLowerCase();
    const scored = catalogue.pages
      .map((page) => {
        const hay = `${page.title} ${page.snippet} ${(page.keywords || []).join(" ")}`.toLowerCase();
        let score = 0;
        for (const token of q.split(/\s+/).filter((t) => t.length > 3)) {
          if (hay.includes(token)) score += 1;
        }
        if (kind === "divorce" && /divorce|separat/.test(hay)) score += 5;
        if (kind === "neighbour" && /neighbour|noise|antisocial/.test(hay)) score += 5;
        return { page, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const extras: OptionExtraNote[] = [];
    const seen = new Set<string>();
    for (const { page } of scored) {
      const pageUrl =
        page.primaryUrl ||
        page.sourceUrls?.[0] ||
        page.oslawSteps?.[0]?.sourceUrl ||
        page.toolMeta?.url ||
        undefined;
      const step = page.oslawSteps?.[0];
      if (step) {
        const detail = stripUrls(`${step.label}: ${step.detail}`);
        if (detail.length > 20 && !seen.has(detail)) {
          seen.add(detail);
          extras.push({ text: detail, url: step.sourceUrl || pageUrl });
        }
      } else {
        const snip = stripUrls(page.snippet || "");
        if (snip.length > 40 && !/^\d+\s+sources/i.test(snip) && !seen.has(page.title)) {
          seen.add(page.title);
          extras.push({
            text: `${page.title}: ${snip.slice(0, 160)}`,
            url: pageUrl,
          });
        }
      }
    }
    return extras.slice(0, 3);
  } catch {
    return [];
  }
}

async function exaFillGaps(
  kind: DisputeKind,
  story: string,
  nation: Nation | null,
): Promise<{ extras: string[]; source: "offline" | "live" | "cache" | "none" }> {
  const solicitor = isSolicitorComplaintStory(story);
  // Only reached for England / Wales / unknown (Scotland and NI return before research).
  const place = nation ? NATION_NAMES[nation] : "England Wales";
  const query = solicitor
    ? solicitorComplaintSearchQuery(story)
    : `${wikiQueryFor(kind, story)} ${place} options process`;
  const matterSlug = solicitor ? "solicitor_complaint" : kind === "divorce" ? "family" : kind;
  const cacheKey = buildExaHitsCacheKey(query, matterSlug);

  const cached = await getPenumbraExaHitsCache(cacheKey);
  if (cached?.hits?.length) {
    return {
      source: "cache",
      extras: cached.hits
        .slice(0, 4)
        .map((h) => stripUrls(`${h.title}: ${h.excerpt}`))
        .filter((t) => t.length > 30),
    };
  }

  if (penumbraOfflineExaEnabled()) {
    const offline = searchOfflineExaIndexForPenumbra(query, {
      matterSlug,
      limit: 6,
      story,
    });
    if (offline.hits.length >= 2) {
      await putPenumbraExaHitsCache({
        cacheKey,
        query,
        matterSlug,
        hits: offline.hits,
      });
      return {
        source: "offline",
        extras: offline.hits
          .slice(0, 4)
          .map((h) => stripUrls(`${h.title}: ${h.excerpt}`))
          .filter((t) => t.length > 30),
      };
    }
  }

  // Production default: no live Exa (use cache/offline). Local/dev: live when key set.
  if (!exaPenumbraConfigured() || !penumbraLiveExaEnabled()) {
    return { extras: [], source: "none" };
  }

  try {
    const live = await searchExaForPenumbra(query, {
      numResults: solicitor ? 8 : 6,
      scope: "allowlist", // solicitor complaints now use allowlist (official domains only)
    });
    if (live.hits.length) {
      await putPenumbraExaHitsCache({
        cacheKey,
        query,
        matterSlug,
        hits: live.hits,
      });
      return {
        source: "live",
        extras: live.hits
          .slice(0, 4)
          .map((h) => stripUrls(`${h.title}: ${h.excerpt}`))
          .filter((t) => t.length > 30),
      };
    }
  } catch (error) {
    console.warn(
      "[cases/explain] Exa fill failed:",
      error instanceof Error ? error.message : error,
    );
  }

  return { extras: [], source: "none" };
}

export type ExplainOptionsResult = {
  kind: DisputeKind;
  /** Short separate chat turns — prefer this over explanationText. */
  explanationMessages: string[];
  explanationText: string;
  options: ExplainedOption[];
  financingNotes: ExplainedOption[];
  gapFillSource: "wiki" | "offline" | "live" | "cache" | "guide_only" | "nation_notice";
  /** The nation the explanation was written for (null = not known). */
  nation: Nation | null;
  /** Set for Scotland / Northern Ireland, where we do not have guidance yet. */
  notice: NationNotice | null;
};

export async function explainDisputeOptions(input: {
  kind: DisputeKind;
  story: string;
  disputeAnswers?: Record<string, string>;
  /** Nation the user told us or we stored on the case. Falls back to location, then the story. */
  nation?: Nation | string | null;
  location?: string | null;
}): Promise<ExplainOptionsResult> {
  const guide = getProcessGuide(input.kind);
  const nation = resolveNation({
    explicit: input.nation,
    location: input.location,
    story: input.story,
  }).nation;
  const notice = nationNotice(nation);

  // Our wiki, process guides and the research loop are England & Wales. For Scotland and
  // Northern Ireland say so and signpost, rather than describing the wrong legal system.
  if (!directoriesCoverNation(nation)) {
    const explanationMessages = nationNoticeMessages(nation);
    return {
      kind: input.kind,
      explanationMessages,
      explanationText: explanationMessages.join("\n\n"),
      options: [],
      financingNotes: [],
      gapFillSource: "nation_notice",
      nation,
      notice,
    };
  }
  // Welsh users get the England & Wales answer plus a note on what is devolved.
  const withNationNote = (messages: string[]): string[] => {
    if (nation !== "wales") return messages;
    const last = messages[messages.length - 1];
    return /not legal advice/i.test(last || "")
      ? [...messages.slice(0, -1), WALES_NOTE, last]
      : [...messages, WALES_NOTE];
  };

  // Prefer the measured UK signpost loop (facet → admit → Exa → write) so V3
  // Ask the Shaman does not fall through to the old keyword wiki path.
  try {
    console.info("[cases/explain] running measured signpost loop");
    const measured = await runMeasuredSignpostLoop(input.story);
    if (measured.mode === "synthesis" && measured.answer?.trim()) {
      const explanationMessages = withNationNote(
        measuredLoopMessages(measured.answer, measured.admitted),
      );
      console.info(
        "[cases/explain] measured loop ok — admitted",
        measured.admitted.length,
      );
      return {
        kind: input.kind,
        explanationMessages,
        explanationText: explanationMessages.join("\n\n"),
        options: guide.options,
        financingNotes: guide.financingNotes,
        gapFillSource: "wiki",
        nation,
        notice,
      };
    }
    console.warn(
      "[cases/explain] measured loop insufficient — falling back:",
      measured.message || measured.mode,
    );
  } catch (error) {
    console.warn(
      "[cases/explain] measured signpost loop failed:",
      error instanceof Error ? error.message : error,
    );
  }

  const fromWiki = await wikiExtras(input.kind, input.story);
  let extras: OptionExtraNote[] = fromWiki;
  let gapFillSource: ExplainOptionsResult["gapFillSource"] =
    fromWiki.length >= 2 ? "wiki" : "guide_only";

  // Always Exa-fill solicitor complaints — wiki packs rarely cover LeO/SRA paths.
  // Also Exa-fill when measured research admitted nothing, so we don't dump the rigid doors template.
  if (fromWiki.length < 2 || isSolicitorComplaintStory(input.story)) {
    const filled = await exaFillGaps(input.kind, input.story, nation);
    if (filled.extras.length) {
      extras = [
        ...fromWiki,
        ...filled.extras.map((text) => ({ text })),
      ];
      gapFillSource =
        filled.source === "none" ? "guide_only" : (filled.source as ExplainOptionsResult["gapFillSource"]);
    }
  }

  // Research path: prefer source notes over the old dispute-process dump.
  if (extras.length >= 1) {
    const researchMessages = withNationNote([
      "Here’s what official sources say that relates to your question:",
      ...extras.slice(0, 5).map((e) => {
        const body = stripUrls(e.text);
        if (!e.url) return body;
        const label = body.split(/[:.]/)[0]?.trim().slice(0, 48) || "Source";
        return `${body}\n[${label}](${e.url})`;
      }),
      "This is general information, not legal advice. Say if you want me to dig further or find someone local.",
    ]);
    return {
      kind: input.kind,
      explanationMessages: researchMessages,
      explanationText: researchMessages.join("\n\n"),
      options: guide.options,
      financingNotes: guide.financingNotes,
      gapFillSource,
      nation,
      notice,
    };
  }

  // Personalise lightly from dispute answers without inventing advice
  const personal: OptionExtraNote[] = [];
  const da = input.disputeAnswers || {};
  if (input.kind === "divorce") {
    const app = (da.divorce_application || "").toLowerCase();
    if (/sole|one[- ]?sid|don'?t agree|does not agree|disagree/.test(app)) {
      personal.push({
        text: "From what you said, a sole application may fit better than a joint one if they won’t cooperate.",
        url: "https://www.gov.uk/divorce/before-you-apply",
      });
    } else if (/joint|mutual|both agree|we agree/.test(app)) {
      personal.push({
        text: "From what you said, a joint application may be possible if you both agree and you feel safe.",
        url: "https://www.gov.uk/divorce/before-you-apply",
      });
    }
    if (/\b(yes|child|kid|son|daughter)\b/i.test(da.divorce_children || "")) {
      personal.push({
        text: "You’ll want a clear plan for the children separately from the divorce form itself.",
        url: "https://www.gov.uk/looking-after-children-divorce",
      });
    }
    if (/\b(home|house|pension|saving|market|complex|yes)\b/i.test(da.divorce_assets || "")) {
      personal.push({
        text: "With a home or pensions involved, sorting money carefully (and often a consent order) matters before you finalise.",
        url: "https://www.gov.uk/money-property-when-relationship-ends",
      });
    }
  }

  const explanationMessages = withNationNote(
    formatOptionsMessages(guide, {
      extras: [...personal, ...extras].slice(0, 4),
    }),
  );

  return {
    kind: input.kind,
    explanationMessages,
    explanationText: explanationMessages.join("\n\n"),
    options: guide.options,
    financingNotes: guide.financingNotes,
    gapFillSource,
    nation,
    notice,
  };
}
