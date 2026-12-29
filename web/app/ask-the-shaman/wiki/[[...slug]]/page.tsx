import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Card, CardContent } from "@/components/ui/card";
import { ThreadHeader } from "@/components/blog/thread-header";
import { RelatedThreads } from "@/components/blog/related-threads";
import { getWikiPageById, listSiblingWikiPages, resolveWikiConcept } from "@/lib/wiki/search";
import { renderWikiInline } from "@/lib/wiki/render-inline";
import { wikiPagePublicPath } from "@/lib/wiki/public-url";
import { stripRawSourcePath } from "@/lib/wiki/source-line";
import { extractWikiExtraSections, extractWikiMidSections, WIKI_EXTRA_HEADINGS, type WikiExtraSection } from "@/lib/wiki/extra-sections";
import { wikiMetaDescription } from "@/lib/wiki/meta-description";
import { resolveWikiSlugRedirect } from "@/lib/wiki/slug-redirects";
import { getWikiHub, wikiBreadcrumbs, WIKI_HUB_ROOT } from "@/lib/wiki/hubs";
import { WikiBreadcrumbs } from "@/components/wiki/wiki-breadcrumbs";
import { WikiHubView } from "@/components/wiki/wiki-hub-view";
import { GuideSearchAb } from "@/components/wiki/guide-search-ab";
import {
  filterRelatedWikiPages,
  matterTypeFromLabel,
} from "@/lib/cases/advocate-relevance";
import { estimateReadingMinutes, toFeedItem } from "@/lib/blog/forum";
import { getWikiPublishMap } from "@/lib/wiki/published";
import type { WikiPageIndex } from "@/lib/wiki/types";

function ExtraSection({ title, section }: { title: string; section: WikiExtraSection | null }) {
  if (!section) return null;
  return (
    <section>
      <h2 className="font-serif text-lg font-semibold">{title}</h2>
      {section.intro.map((para) => (
        <p key={para} className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {renderWikiInline(para)}
        </p>
      ))}
      {section.bullets.length ? (
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-foreground marker:text-gold">
          {section.bullets.map((item) => (
            <li key={item}>{renderWikiInline(item)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type PageProps = {
  params: Promise<{ slug?: string[] }>;
};

/** Accept both %2F-encoded single segments and real multi-segment paths. */
function wikiIdFromSlugParam(slug: string[] | undefined): string {
  if (!slug?.length) return "";
  return slug.map((part) => decodeURIComponent(part)).join("/");
}

/**
 * Page-level backup for legacy %2F wiki URLs.
 * Middleware also 308s these; keep this for cases where the catch-all still
 * receives a single encoded segment.
 */
function redirectEncodedSlashForm(slug: string[] | undefined, id: string, exists: boolean) {
  if (!exists || !id.includes("/")) return;
  if (slug?.length === 1) {
    permanentRedirect(wikiPagePublicPath(id));
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const rawId = wikiIdFromSlugParam(slug);
  if (!rawId) permanentRedirect(wikiPagePublicPath(WIKI_HUB_ROOT));
  const remapped = resolveWikiSlugRedirect(rawId);
  if (remapped && remapped !== rawId) permanentRedirect(wikiPagePublicPath(remapped));
  const id = rawId;
  const page = id ? getWikiPageById(id) : null;
  const hub = !page && id ? getWikiHub(id) : null;
  redirectEncodedSlashForm(slug, id, Boolean(page || hub));
  const canonical = id ? wikiPagePublicPath(id) : undefined;
  if (hub) {
    const isRoot = !hub.id.includes("/");
    return {
      title: isRoot ? "Legal guides by area" : `${hub.title}: who helps guides`,
      description: isRoot
        ? "Browse England and Wales signposting guides by area of law. Find who can help, not legal advice."
        : `England and Wales signposting guides for ${hub.title.toLowerCase()} problems: who can help, free advice routes and next steps. Not legal advice.`,
      alternates: canonical ? { canonical } : undefined,
      robots: hub.indexable ? { index: true, follow: true } : { index: false, follow: true },
    };
  }
  return {
    title: page?.title ?? "Wiki article",
    description: wikiMetaDescription(page),
    alternates: canonical ? { canonical } : undefined,
    robots: page ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function WikiArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const rawId = wikiIdFromSlugParam(slug);
  if (!rawId) permanentRedirect(wikiPagePublicPath(WIKI_HUB_ROOT));
  const remapped = resolveWikiSlugRedirect(rawId);
  if (remapped && remapped !== rawId) permanentRedirect(wikiPagePublicPath(remapped));
  const id = rawId;
  const page = id ? getWikiPageById(id) : null;
  const hub = !page && id ? getWikiHub(id) : null;
  redirectEncodedSlashForm(slug, id, Boolean(page || hub));
  if (hub) return <WikiHubView hub={hub} />;
  if (!page) notFound();
  const pageMatter =
    matterTypeFromLabel(page.category) ||
    matterTypeFromLabel(page.title) ||
    matterTypeFromLabel(page.id);
  const pageContext = [page.title, page.category, page.summary, page.id];
  const relatedRaw = page.relatedConcepts.slice(0, 12).map((concept) => ({
    concept,
    label: concept.replace(/^\[\[|\]\]$/g, ""),
    match: resolveWikiConcept(concept),
  }));
  // Prefer fewer related topics over cross-domain links (e.g. Wills on an employment guide).
  const relatedMatched = relatedRaw.filter((item) => item.match && item.match.id !== page.id);
  const relatedAllowed = new Set(
    filterRelatedWikiPages(
      relatedMatched.map((item) => ({
        title: item.match!.title,
        summary: item.match!.summary,
        category: item.match!.category,
        id: item.match!.id,
      })),
      pageContext,
      { matterType: pageMatter },
    ).map((p) => p.id),
  );
  const related = relatedRaw.filter((item) => {
    if (!item.match || item.match.id === page.id) return true; // keep unresolved labels
    return relatedAllowed.has(item.match.id);
  });
  const linkedIds = new Set(
    related.flatMap((item) => (item.match && item.match.id !== page.id ? [item.match.id] : [])),
  );
  const siblings = filterRelatedWikiPages(
    listSiblingWikiPages(page.id, 8).filter((item) => !linkedIds.has(item.id)),
    pageContext,
    { matterType: pageMatter },
  ).slice(0, 5);
  const extra = extractWikiExtraSections(page.content);
  const mid = extractWikiMidSections(page.content);
  const hasHowWeHelp = Boolean(extra.howWeHelp) || mid.some((row) => row.title === WIKI_EXTRA_HEADINGS.howWeHelp);
  const hasNextStep = Boolean(extra.nextStep);
  const guideAbProps = {
    guideId: page.id,
    guideTitle: page.title,
    hasHowWeHelp,
    hasNextStep,
  };
  const publishMap = getWikiPublishMap();
  const publishedAt =
    publishMap[page.id]?.publishedAt ?? publishMap[page.id]?.updatedAt ?? null;
  const readingMinutes = estimateReadingMinutes(page);
  const shareUrl = wikiPagePublicPath(page.id);

  const relatedPages: WikiPageIndex[] = [];
  const seenRelated = new Set<string>([page.id]);
  for (const item of related) {
    if (!item.match || seenRelated.has(item.match.id)) continue;
    seenRelated.add(item.match.id);
    relatedPages.push(item.match);
  }
  for (const sibling of siblings) {
    if (seenRelated.has(sibling.id)) continue;
    seenRelated.add(sibling.id);
    relatedPages.push(sibling);
  }
  const relatedThreads = relatedPages.slice(0, 8).map((relatedPage) =>
    toFeedItem(
      {
        ...relatedPage,
        publishedAt:
          publishMap[relatedPage.id]?.publishedAt ??
          publishMap[relatedPage.id]?.updatedAt ??
          null,
      },
      wikiPagePublicPath(relatedPage.id),
    ),
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:py-8">
        <ThreadHeader
          title={page.title}
          category={page.category}
          publishedAt={publishedAt}
          readingMinutes={readingMinutes}
          shareUrl={shareUrl}
        />

        <div className="mt-4">
          <WikiBreadcrumbs
            crumbs={wikiBreadcrumbs(page.id)}
            current={page.title}
            currentHref={wikiPagePublicPath(page.id)}
          />
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Also in{" "}
          <Link href="/ask-the-shaman" className="font-medium text-primary hover:underline">
            Ask the Shaman
          </Link>
        </p>

        <div className="mt-6 space-y-6 rounded-lg border border-border/70 bg-card px-4 py-5 sm:px-5">
          {page.summary ? (
            <section>
              <h2 className="font-serif text-lg font-semibold">Summary</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {renderWikiInline(page.summary)}
              </p>
            </section>
          ) : null}

          {/*
            A/B search prompts mount client-side only (Suspense for useSearchParams).
            SSR HTML stays identical for control and crawlers: no cloaking of guide body.
          */}
          <Suspense fallback={null}>
            <GuideSearchAb {...guideAbProps} slot="top" />
          </Suspense>

          {page.keyInformation.length ? (
            <section>
              <h2 className="font-serif text-lg font-semibold">Key information</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-foreground marker:text-gold">
                {page.keyInformation.map((item) => (
                  <li key={item}>{renderWikiInline(item)}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {mid.map(({ title, section }) => (
            <ExtraSection key={title} title={title} section={section} />
          ))}

          {page.practicalGuidance.length ? (
            <section>
              <h2 className="font-serif text-lg font-semibold">Practical guidance</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-foreground marker:text-gold">
                {page.practicalGuidance.map((item) => (
                  <li key={item}>{renderWikiInline(item)}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {related.length ? (
            <section>
              <h2 className="font-serif text-lg font-semibold">Related topics</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {related.map(({ concept, label, match }) => {
                  const className =
                    "rounded-full border border-border bg-muted px-3 py-1 text-xs text-foreground hover:border-gold/40";
                  if (!match || match.id === page.id) {
                    return (
                      <span key={concept} className={className}>
                        {label}
                      </span>
                    );
                  }
                  return (
                    <Link key={concept} href={wikiPagePublicPath(match.id)} className={className}>
                      {label}
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

          {extra.nextStep ? (
            <Card className="border-gold/40">
              <CardContent className="p-5">
                <ExtraSection title={WIKI_EXTRA_HEADINGS.nextStep} section={extra.nextStep} />
              </CardContent>
            </Card>
          ) : null}

          <Suspense fallback={null}>
            <GuideSearchAb {...guideAbProps} slot="bottom" />
          </Suspense>

          {page.sources.length ? (
            <Card className="border-gold/20">
              <CardContent className="p-5">
                <h2 className="font-serif text-lg font-semibold">Sources</h2>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-xs text-muted-foreground marker:text-gold">
                  {page.sources.slice(0, 10).map((source) => (
                    <li key={source}>{renderWikiInline(stripRawSourcePath(source))}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <RelatedThreads items={relatedThreads} />

        <p className="mt-10 text-xs leading-relaxed text-muted-foreground">
          {extra.disclaimer ? (
            renderWikiInline(extra.disclaimer)
          ) : (
            <>
              This is signposting information from the Legal Shaman wiki, not legal advice. Always consult
              a qualified solicitor for your situation.
            </>
          )}
        </p>
      </main>
      <Footer />
    </div>
  );
}
