/**
 * Wiki guide on-page Ask the Shaman search A/B (v1).
 *
 * Control: current guide HTML (what crawlers always see in the SSR response).
 * Variant: client-only search prompts + missing help / next-step CTAs.
 *
 * Kill switches (any one forces control):
 * - NEXT_PUBLIC_GUIDE_SEARCH_AB=off|0|false
 * - PostHog boolean flag `guide-search-ab` disabled or evaluating false
 *
 * Preview: append ?guide_ab=control|variant
 */

export const GUIDE_SEARCH_AB = {
  experimentId: "guide_search_ab_v1",
  /** PostHog master switch (boolean). Off → every visitor stays on control. */
  flagKey: "guide-search-ab",
  storageVariantKey: "ls_guide_search_ab_variant",
  storageVisitorKey: "ls_guide_search_ab_vid",
  queryParam: "guide_ab",
} as const;

export type GuideSearchAbVariant = "control" | "variant";

export type GuideSearchPromptPlacement = "top" | "bottom" | "cta";

/** Env kill switch. Default on so preview works; PostHog can still force control. */
export function isGuideSearchAbEnvEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_GUIDE_SEARCH_AB?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (flag === "1" || flag === "true" || flag === "on") return true;
  return true;
}

export function parseGuideAbOverride(
  raw: string | null | undefined,
): GuideSearchAbVariant | null {
  const v = (raw || "").trim().toLowerCase();
  if (v === "control" || v === "a") return "control";
  if (v === "variant" || v === "b" || v === "test") return "variant";
  return null;
}

/** Stable 32-bit FNV-1a hash for sticky bucketing. */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 50/50 sticky assignment from a visitor id. */
export function assignGuideSearchAb(visitorId: string): GuideSearchAbVariant {
  const id = visitorId.trim();
  if (!id) return "control";
  return fnv1a32(`${GUIDE_SEARCH_AB.experimentId}:${id}`) % 2 === 0
    ? "control"
    : "variant";
}

export function newGuideSearchVisitorId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Topic-seeded draft for the Ask the Shaman composer.
 * British English, no dashes, signposting voice.
 */
export function guideTopicSearchDraft(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) return "I need help with this situation";
  return `I need help with ${clean}`;
}

export function buildGuideAskHref(opts: {
  query: string;
  guideId: string;
  placement: GuideSearchPromptPlacement;
}): string {
  const params = new URLSearchParams();
  const q = opts.query.trim();
  if (q) params.set("q", q);
  params.set("utm_source", "guide");
  params.set("utm_medium", "wiki");
  params.set("utm_campaign", GUIDE_SEARCH_AB.experimentId);
  params.set("utm_content", opts.placement);
  params.set("from_guide", opts.guideId);
  return `/ask-the-shaman?${params.toString()}`;
}

/** Fallback copy when an older guide lacks "How Legal Shaman helps". */
export function fallbackHowWeHelpBullets(title: string): string[] {
  const topic = title.replace(/\s+/g, " ").trim() || "this topic";
  return [
    `Describe your situation once in Ask the Shaman. It explains, in plain English, the law on ${topic} in England and Wales, with links to official sources.`,
    "Matching Help then lists the free services that fit your facts and says what each will and will not do.",
    "Legal Shaman signposts and explains the law. It does not give legal advice or act for you.",
  ];
}

/** Fallback copy when an older guide lacks "Next step". */
export function fallbackNextStepText(): string {
  return "Not sure which free door fits your facts? Ask the Shaman on the Legal Shaman home page. Describe the situation once and get the next step.";
}
