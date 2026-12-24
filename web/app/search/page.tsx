import { runDirectorySearch } from "@/lib/legal-search/run-directory-search";
import { getDistinctCities, getListingsBySubcategory } from "@/lib/data";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { Card, CardContent } from "@/components/ui/card";
import {
  DirectorySearchTracking,
  type DirectoryImpressionRow,
} from "@/components/search/directory-search-tracking";
import {
  RefinementChips,
  RefinementPromptTracked,
} from "@/components/search/refinement-prompt-tracked";
import { SearchFormWithSuggestions } from "@/components/search-form-with-suggestions";
import { SearchDirectorySidebar } from "@/components/search-directory-sidebar";
import { DirectorySearchResults } from "@/components/search/directory-search-results";
import { RedditResults } from "@/components/search/reddit-results";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import type { LegacyGetRow } from "@/lib/legal-search/legacy-get-response";
import { enableMapSearch, enableSearchDebug } from "@/lib/legal-search/config";
import { buildMapMarkers } from "@/lib/search/map-results";
import { SearchDebugPanel } from "@/components/search/search-debug-panel";
import { OslawTrendingMarquee } from "@/components/oslaw/trending-marquee";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { SearchResultsGate } from "@/components/search/search-results-gate";
import { requireSearchAuthEnabled } from "@/lib/auth/search-auth-config";
import { compareParamEnabled } from "@/lib/search/compare-flag";
import { displayNameForSlug } from "@/lib/legal/taxonomy";
import { MediationFreeSchemes } from "@/components/search/mediation-free-schemes";
import { parseMediationDirectoryArea } from "@/lib/search/mediation-directory-routes";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    free?: string;
    legalAid?: string;
    city?: string;
    source?: string;
    reddit?: string;
    practiceArea?: string;
    location?: string;
    mediation?: string;
    entity?: string;
    compare?: string;
  }>;
};

function impressionRowsFromLegacy(rows: LegacyGetRow[]): DirectoryImpressionRow[] {
  return rows.map((row) => {
    if (row.kind === "adlGroup") {
      return { resultId: row.firmGroupId, resultSource: "legal_aid" as const };
    }
    if (row.kind === "adl" && "sourceType" in row && row.sourceType === "sra") {
      return { resultId: row.id, resultSource: "sra" as const };
    }
    return { resultId: row.id, resultSource: "curated_listing" as const };
  });
}

export default async function SearchPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const q = (sp.q || "").trim();
  const freeOnly = sp.free === "1";
  const legalAidOnly = sp.legalAid === "1";
  const cityFacet = (sp.city || "").trim();
  const source = sp.source?.trim();
  const redditEnabled = sp.reddit === "1";
  const practiceArea = sp.practiceArea?.trim();
  const location = sp.location?.trim();
  const mediationArea = sp.mediation?.trim()
    ? parseMediationDirectoryArea(sp.mediation)
    : undefined;
  const initialExpandedEntity = sp.entity?.trim() || undefined;
  const showCompare = compareParamEnabled(sp.compare);

  const cities = getDistinctCities({ max: 32 });
  const currentUser = await getCurrentUser();
  const isAuthenticated = Boolean(currentUser);
  const searchAuthOn = requireSearchAuthEnabled();
  const hasStructuredFilters = Boolean(practiceArea || location || cityFacet);
  const canRunSearch =
    (q.length >= 2 || hasStructuredFilters) && (!searchAuthOn || isAuthenticated);
  /** Free-text query, or a synthetic query when the landing card only sends filters. */
  const effectiveQuery =
    q.length >= 2
      ? q
      : [practiceArea ? displayNameForSlug(practiceArea) : "", location || cityFacet || ""]
          .filter(Boolean)
          .join(" ")
          .trim() || "solicitor";

  const compareRestoreParams = new URLSearchParams();
  if (q) compareRestoreParams.set("q", q);
  if (freeOnly) compareRestoreParams.set("free", "1");
  if (legalAidOnly) compareRestoreParams.set("legalAid", "1");
  if (cityFacet) compareRestoreParams.set("city", cityFacet);
  if (source) compareRestoreParams.set("source", source);
  if (practiceArea) compareRestoreParams.set("practiceArea", practiceArea);
  if (location) compareRestoreParams.set("location", location);
  if (mediationArea && mediationArea !== "family") {
    compareRestoreParams.set("mediation", mediationArea);
  }
  const compareRestoreHref = `/search?${compareRestoreParams.toString()}`;

  const dir = canRunSearch
      ? await runDirectorySearch({
          query: effectiveQuery,
          limit: 60,
          semantic: false,
          freeOnly,
          legalAidOnly,
          city: cityFacet,
          source,
          practiceArea,
          location,
        })
      : null;

  const rows: LegacyGetRow[] = (dir?.legacyRows ?? []) as LegacyGetRow[];
  const explanations = dir?.results.map((r) => r.explanation) ?? [];
  const debugByIndex = dir?.results.map((r) => r.debug) ?? [];
  const showSearchDebug = enableSearchDebug() && Boolean(dir?.searchDebug);
  const parsedPracticeArea = dir?.parsedQuery?.practiceAreaSlug ?? practiceArea;
  const parsedLocation = dir?.parsedQuery?.location ?? location ?? cityFacet;

  const citizensFallback = getListingsBySubcategory("citizens-advice").slice(0, 3);
  const mapPayload = dir && enableMapSearch() ? buildMapMarkers(dir.results) : null;
  const wideLayout = Boolean(mapPayload?.markers.length);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <OslawTrendingMarquee />
      {canRunSearch ? (
        <DirectorySearchTracking
          searchKey={`${effectiveQuery}|${freeOnly}|${legalAidOnly}|${cityFacet}|${source ?? ""}|${practiceArea ?? ""}|${location ?? ""}`}
          q={effectiveQuery}
          resultCount={rows.length}
          rows={impressionRowsFromLegacy(rows)}
          parsedPracticeArea={(dir?.parsedQuery?.practiceAreaSlug ?? practiceArea) ?? undefined}
          parsedLocation={(dir?.parsedQuery?.location ?? location ?? cityFacet) ?? undefined}
          freeOnly={freeOnly}
          legalAidOnly={legalAidOnly}
          city={cityFacet || undefined}
        />
      ) : null}
      <div className={`mx-auto flex-1 px-4 py-10 ${wideLayout ? "max-w-7xl" : "max-w-5xl"}`}>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-2 font-serif text-3xl font-semibold text-primary">Search directory</h1>
            <p className="text-sm text-muted-foreground">
              Search curated listings, legal aid providers, and SRA organisations. This is not legal advice.
            </p>
          </div>
          <Link
            href="/bookmarks"
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <Bookmark className="h-4 w-4" />
            Bookmarks
          </Link>
        </div>

        <RedditResults query={q} enabled={redditEnabled && isAuthenticated} />

        <SearchFormWithSuggestions
          key={`${q}|${freeOnly}|${legalAidOnly}|${cityFacet}|${location ?? ""}|${practiceArea ?? ""}|${mediationArea ?? ""}`}
          initialQuery={q}
          initialFreeOnly={freeOnly}
          initialLegalAidOnly={legalAidOnly}
          initialCity={cityFacet}
          cities={cities}
          preservedLocation={location}
          preservedPracticeArea={practiceArea}
          preservedMediation={mediationArea && mediationArea !== "family" ? mediationArea : undefined}
        />

        <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
          <SearchDirectorySidebar
            q={q.length >= 2 ? q : effectiveQuery}
            freeOnly={freeOnly}
            legalAidOnly={legalAidOnly}
            city={cityFacet}
            source={source}
            practiceArea={practiceArea}
            location={location}
          />

          <div>
            {mediationArea && mediationArea !== "family" ? (
              <MediationFreeSchemes area={mediationArea} />
            ) : null}
            {canRunSearch &&
            dir?.parsedQuery?.queryConfidence === "medium" &&
            dir.parsedQuery.taxonomySummary ? (
              <Card className="mb-4 border-sky-200/70 bg-sky-50/50 dark:border-sky-900/40 dark:bg-sky-950/25">
                <CardContent className="p-3 text-sm leading-relaxed text-foreground">
                  {dir.parsedQuery.taxonomySummary}
                  {dir.vagueRescueNotice ? (
                    <p className="mt-2 text-muted-foreground">{dir.vagueRescueNotice}</p>
                  ) : null}
                  {dir.parsedQuery.refinementChips?.length ? (
                    <RefinementChips
                      baseQuery={effectiveQuery}
                      chips={dir.parsedQuery.refinementChips}
                      parsedPracticeArea={parsedPracticeArea ?? undefined}
                      parsedLocation={parsedLocation ?? undefined}
                      freeOnly={freeOnly}
                      legalAidOnly={legalAidOnly}
                      city={cityFacet || undefined}
                    />
                  ) : dir.parsedQuery.refinementQuestion ? (
                    <RefinementPromptTracked
                      q={effectiveQuery}
                      question={dir.parsedQuery.refinementQuestion}
                      parsedPracticeArea={parsedPracticeArea ?? undefined}
                      parsedLocation={parsedLocation ?? undefined}
                    />
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
            {q.length > 0 && q.length < 2 && !hasStructuredFilters && (
              <p className="text-sm text-muted-foreground">Enter at least 2 characters to search.</p>
            )}
            {!canRunSearch && !q && !hasStructuredFilters ? (
              <p className="text-sm text-muted-foreground">
                Enter a search, or choose a location and area of law.
              </p>
            ) : null}

            {dir?.coverageNotice ? (
              <Card className="mb-4 border-amber-200/70 bg-amber-50/50 dark:border-amber-900/40 dark:bg-amber-950/25">
                <CardContent className="p-3 text-sm leading-relaxed text-foreground">
                  {dir.coverageNotice}
                </CardContent>
              </Card>
            ) : null}

            {showSearchDebug && dir?.searchDebug ? (
              <div className="mb-4">
                <SearchDebugPanel searchDebug={dir.searchDebug} />
              </div>
            ) : null}
            {canRunSearch && (
              <SearchResultsGate query={effectiveQuery} isAuthenticated={isAuthenticated}>
                <DirectorySearchResults
                  rows={rows}
                  explanations={explanations}
                  debugByIndex={debugByIndex}
                  q={effectiveQuery}
                  initialExpandedId={initialExpandedEntity}
                  parsedPracticeArea={parsedPracticeArea ?? undefined}
                  parsedLocation={parsedLocation ?? undefined}
                  freeOnly={freeOnly}
                  legalAidOnly={legalAidOnly}
                  cityFacet={cityFacet}
                  markers={mapPayload?.markers ?? []}
                  missingCoordinatesCount={mapPayload?.missingCoordinatesCount ?? 0}
                  externalFallback={dir?.externalFallback ?? null}
                  citizensFallback={citizensFallback}
                  showCompare={showCompare}
                  compareRestoreHref={compareRestoreHref}
                />
              </SearchResultsGate>
            )}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
