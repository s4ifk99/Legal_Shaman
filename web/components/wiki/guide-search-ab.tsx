"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import posthog from "posthog-js";
import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";
import {
  GUIDE_SEARCH_AB,
  assignGuideSearchAb,
  buildGuideAskHref,
  guideTopicSearchDraft,
  isGuideSearchAbEnvEnabled,
  newGuideSearchVisitorId,
  parseGuideAbOverride,
  type GuideSearchAbVariant,
  type GuideSearchPromptPlacement,
} from "@/lib/analytics/guide-search-ab";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { WIKI_EXTRA_HEADINGS } from "@/lib/wiki/extra-sections";

type Props = {
  guideId: string;
  guideTitle: string;
  /** Where this instance sits in the article. */
  slot: "top" | "bottom";
  hasHowWeHelp: boolean;
  hasNextStep: boolean;
};

function readStoredVisitorId(): string {
  try {
    const existing = localStorage.getItem(GUIDE_SEARCH_AB.storageVisitorKey);
    if (existing?.trim()) return existing.trim();
    const created = newGuideSearchVisitorId();
    localStorage.setItem(GUIDE_SEARCH_AB.storageVisitorKey, created);
    return created;
  } catch {
    return newGuideSearchVisitorId();
  }
}

function readStoredVariant(): GuideSearchAbVariant | null {
  try {
    return parseGuideAbOverride(localStorage.getItem(GUIDE_SEARCH_AB.storageVariantKey));
  } catch {
    return null;
  }
}

function writeStoredVariant(variant: GuideSearchAbVariant) {
  try {
    localStorage.setItem(GUIDE_SEARCH_AB.storageVariantKey, variant);
  } catch {
    /* private mode / quota */
  }
}

/**
 * Resolve sticky variant after mount. SSR and first paint stay on control
 * so crawlers and HTML snapshots always match the indexed guide.
 */
function resolveVariant(override: GuideSearchAbVariant | null): GuideSearchAbVariant {
  if (!isGuideSearchAbEnvEnabled()) return "control";
  if (override) return override;

  const stored = readStoredVariant();
  if (stored) return stored;

  const visitorId = readStoredVisitorId();
  const assigned = assignGuideSearchAb(visitorId);
  writeStoredVariant(assigned);
  return assigned;
}

function SearchPrompt({
  guideId,
  guideTitle,
  placement,
  draft,
  onDraftChange,
}: {
  guideId: string;
  guideTitle: string;
  placement: GuideSearchPromptPlacement;
  draft: string;
  onDraftChange: (value: string) => void;
}) {
  const router = useRouter();
  const inputId = useId();

  function goAsk(query: string) {
    const trimmed = query.trim() || guideTopicSearchDraft(guideTitle);
    captureProductEvent(JOURNEY_EVENTS.guideSearchPromptClicked, {
      experiment: GUIDE_SEARCH_AB.experimentId,
      variant: "variant",
      placement,
      guide_id: guideId,
      guide_title: guideTitle,
      query_len: trimmed.length,
    });
    router.push(
      buildGuideAskHref({
        query: trimmed,
        guideId,
        placement,
      }),
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    goAsk(draft);
  }

  return (
    <section
      className="rounded-xl border border-gold/35 bg-card/80 p-4 shadow-sm"
      aria-label="Ask the Shaman about this guide"
      data-guide-search-ab="prompt"
      data-placement={placement}
    >
      <label htmlFor={inputId} className="block font-serif text-base font-semibold text-foreground">
        Have a question about this guide?
      </label>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Ask the Shaman in your own words. Signposting for England and Wales. Not legal advice.
      </p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <div className="relative min-h-11 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id={inputId}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            className="h-11 border-gold/30 pl-10 text-sm"
            placeholder={guideTopicSearchDraft(guideTitle)}
            minLength={2}
            required
            autoComplete="off"
          />
        </div>
        <Button
          type="submit"
          className="h-11 shrink-0 bg-gold px-5 text-gold-foreground hover:bg-gold/90"
        >
          Ask the Shaman
        </Button>
      </form>
    </section>
  );
}

function trackCtaClick(opts: {
  guideId: string;
  guideTitle: string;
  draft: string;
}) {
  captureProductEvent(JOURNEY_EVENTS.guideSearchPromptClicked, {
    experiment: GUIDE_SEARCH_AB.experimentId,
    variant: "variant",
    placement: "cta",
    guide_id: opts.guideId,
    guide_title: opts.guideTitle,
    query_len: (opts.draft.trim() || guideTopicSearchDraft(opts.guideTitle)).length,
  });
}

function FallbackHelpSections({
  guideId,
  guideTitle,
  showHowWeHelp,
  showNextStep,
  draft,
}: {
  guideId: string;
  guideTitle: string;
  showHowWeHelp: boolean;
  showNextStep: boolean;
  draft: string;
}) {
  const askHref = buildGuideAskHref({
    query: draft.trim() || guideTopicSearchDraft(guideTitle),
    guideId,
    placement: "cta",
  });
  const topic = guideTitle.replace(/\s+/g, " ").trim() || "this topic";

  if (!showHowWeHelp && !showNextStep) return null;

  return (
    <div className="space-y-6" data-guide-search-ab="fallback-cta">
      {showHowWeHelp ? (
        <section>
          <h2 className="font-serif text-lg font-semibold">{WIKI_EXTRA_HEADINGS.howWeHelp}</h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-foreground marker:text-gold">
            <li>
              Describe your situation once in{" "}
              <Link
                href={askHref}
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => trackCtaClick({ guideId, guideTitle, draft })}
              >
                Ask the Shaman
              </Link>
              . It explains, in plain English, the law on {topic} in England and Wales, with links to
              official sources.
            </li>
            <li>
              Matching Help then lists the free services that fit your facts and says what each will
              and will not do.
            </li>
            <li>
              Legal Shaman signposts and explains the law. It does not give legal advice or act for
              you.
            </li>
          </ul>
        </section>
      ) : null}

      {showNextStep ? (
        <Card className="border-gold/40">
          <CardContent className="p-5">
            <h2 className="font-serif text-lg font-semibold">{WIKI_EXTRA_HEADINGS.nextStep}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Not sure which free door fits your facts?{" "}
              <Link
                href={askHref}
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => trackCtaClick({ guideId, guideTitle, draft })}
              >
                Ask the Shaman
              </Link>{" "}
              on the Legal Shaman home page. Describe the situation once and get the next step.
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * Client-only A/B surface for wiki guides.
 * Renders nothing for control, bots, and SSR so indexed HTML stays unchanged.
 */
export function GuideSearchAb({
  guideId,
  guideTitle,
  slot,
  hasHowWeHelp,
  hasNextStep,
}: Props) {
  const searchParams = useSearchParams();
  const [variant, setVariant] = useState<GuideSearchAbVariant | null>(null);
  const [flagReady, setFlagReady] = useState(false);
  const [flagAllows, setFlagAllows] = useState(true);
  const [draft, setDraft] = useState(() => guideTopicSearchDraft(guideTitle));
  const exposedKeyRef = useRef<string | null>(null);

  const override = useMemo(
    () => parseGuideAbOverride(searchParams?.get(GUIDE_SEARCH_AB.queryParam)),
    [searchParams],
  );

  useEffect(() => {
    setVariant(resolveVariant(override));
  }, [override]);

  useEffect(() => {
    if (override) {
      writeStoredVariant(override);
    }
  }, [override]);

  // PostHog kill switch: when the flag is off, force control without a redeploy.
  useEffect(() => {
    let cancelled = false;

    const applyFlag = () => {
      if (cancelled) return;
      try {
        const enabled = posthog.isFeatureEnabled(GUIDE_SEARCH_AB.flagKey);
        // undefined → flags not loaded yet; keep allowing until we know.
        if (enabled === undefined) return;
        setFlagAllows(Boolean(enabled));
        setFlagReady(true);
      } catch {
        setFlagReady(true);
        setFlagAllows(true);
      }
    };

    applyFlag();
    try {
      posthog.onFeatureFlags(applyFlag);
    } catch {
      setFlagReady(true);
      setFlagAllows(true);
    }

    const timer = window.setTimeout(() => {
      if (!cancelled) {
        setFlagReady(true);
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const effective: GuideSearchAbVariant =
    !isGuideSearchAbEnvEnabled() || (flagReady && !flagAllows)
      ? "control"
      : variant ?? "control";

  // Record exposure once from the top slot so control and variant both get a fair
  // denominator without double counting the bottom instance.
  useEffect(() => {
    if (slot !== "top") return;
    if (variant === null) return;
    if (!flagReady && !override) return;

    const exposed = effective;
    const key = `${guideId}:${exposed}:${flagAllows ? 1 : 0}`;
    if (exposedKeyRef.current === key) return;
    exposedKeyRef.current = key;

    try {
      posthog.register({
        guide_search_ab: exposed,
        guide_search_ab_experiment: GUIDE_SEARCH_AB.experimentId,
      });
    } catch {
      /* PostHog not ready */
    }

    captureProductEvent(JOURNEY_EVENTS.guideSearchAbExposed, {
      experiment: GUIDE_SEARCH_AB.experimentId,
      variant: exposed,
      guide_id: guideId,
      guide_title: guideTitle,
      has_how_we_help: hasHowWeHelp,
      has_next_step: hasNextStep,
      flag_allows: flagAllows,
      preview_override: Boolean(override),
    });
  }, [
    slot,
    variant,
    effective,
    flagReady,
    flagAllows,
    override,
    guideId,
    guideTitle,
    hasHowWeHelp,
    hasNextStep,
  ]);

  if (effective !== "variant") return null;

  // Top slot: search only. Bottom slot: search again + missing CTAs.
  if (slot === "top") {
    return (
      <div data-guide-search-ab="variant" data-slot="top">
        <SearchPrompt
          guideId={guideId}
          guideTitle={guideTitle}
          placement="top"
          draft={draft}
          onDraftChange={setDraft}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-guide-search-ab="variant" data-slot="bottom">
      <SearchPrompt
        guideId={guideId}
        guideTitle={guideTitle}
        placement="bottom"
        draft={draft}
        onDraftChange={setDraft}
      />
      <FallbackHelpSections
        guideId={guideId}
        guideTitle={guideTitle}
        showHowWeHelp={!hasHowWeHelp}
        showNextStep={!hasNextStep}
        draft={draft}
      />
    </div>
  );
}
