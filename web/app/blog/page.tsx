import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ForumPostRow } from "@/components/blog/forum-post-row";
import { ForumSortTabs } from "@/components/blog/forum-sort-tabs";
import { CommunitySidebar } from "@/components/blog/community-sidebar";
import { getWikiIndex } from "@/lib/wiki/load-index";
import { listWikiCategories, searchWikiPages } from "@/lib/wiki/search";
import { wikiPagePublicPath } from "@/lib/wiki/public-url";
import {
  gateWikiSearchHits,
  issueFocusedSearchQuery,
  matterTypeFromLabel,
} from "@/lib/cases/advocate-relevance";
import { resolveLegalIssueFromQuery } from "@/lib/legal/taxonomy";
import {
  attachHrefs,
  buildBlogFeed,
  toFeedItem,
  type BlogSort,
} from "@/lib/blog/forum";
import { getWikiPublishMap } from "@/lib/wiki/published";

export const metadata: Metadata = {
  title: "Blog: legal guidance and who helps guides",
  description:
    "Browse Legal Shaman’s indexed UK legal wiki: situation guides, who helps and practical next steps. Signposting only, not legal advice.",
  alternates: { canonical: "/blog" },
};

type PageProps = {
  searchParams: Promise<{ q?: string; category?: string; sort?: string }>;
};

function parseSort(raw: string | undefined): BlogSort {
  return raw?.toLowerCase() === "top" ? "top" : "new";
}

export default async function BlogHubPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const q = (sp.q || "").trim();
  const categoryFilter = (sp.category || "").trim().toLowerCase();
  const sort = parseSort(sp.sort);

  const index = getWikiIndex();
  const categories = listWikiCategories();
  const dates = getWikiPublishMap();

  let feedTitle = sort === "top" ? "Top discussions" : "New discussions";
  let feedItems = attachHrefs(
    buildBlogFeed({
      pages: index.pages,
      sort,
      category: categoryFilter || undefined,
      limit: 40,
    }),
    wikiPagePublicPath,
  );

  if (categoryFilter) {
    feedTitle = `Flair: ${categoryFilter.replace(/_/g, " ")}`;
  }

  if (q) {
    const resolution = resolveLegalIssueFromQuery(q);
    const matter =
      matterTypeFromLabel(resolution?.taxonomySlug) ||
      matterTypeFromLabel(resolution?.canonicalName) ||
      null;
    const focused = issueFocusedSearchQuery(q, matter, [resolution?.taxonomySlug]);
    const results = gateWikiSearchHits(searchWikiPages(focused || q, 40), q, {
      matterType: matter,
      extraContext: [resolution?.taxonomySlug, resolution?.canonicalName],
    });
    feedTitle = `Results for “${q}”`;
    const byId = new Map(index.pages.map((p) => [p.id, p]));
    feedItems = results.flatMap((hit) => {
      const page = byId.get(hit.id);
      if (!page) return [];
      return [
        toFeedItem(
          {
            ...page,
            summary: hit.summary || page.summary,
            publishedAt: dates[page.id]?.publishedAt ?? dates[page.id]?.updatedAt ?? null,
          },
          wikiPagePublicPath(page.id),
        ),
      ];
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-8">
        <header className="mb-5 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-gold">r/LegalShaman</p>
          <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">Blog</h1>
          <p className="max-w-2xl text-sm text-muted-foreground md:text-base">
            A Reddit style feed of indexed wiki guidance: situation explainers the Ask the Shaman
            agent cites. Your uploaded letters and photos stay private on Your case; they are never
            published here.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-4">
            <form action="/blog" method="get" className="rounded-lg border border-border/70 bg-card p-3">
              {sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
              {categoryFilter ? (
                <input type="hidden" name="category" value={categoryFilter} />
              ) : null}
              <label className="block text-sm font-medium text-foreground">
                Search discussions
                <input
                  name="q"
                  defaultValue={q}
                  placeholder="e.g. parking fine, deposit, eviction…"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm"
                />
              </label>
              <button
                type="submit"
                className="mt-3 inline-flex h-9 items-center rounded-xl border border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary hover:bg-primary/10"
              >
                Search
              </button>
            </form>

            <ForumSortTabs sort={sort} category={categoryFilter || undefined} q={q || undefined} />

            <section aria-labelledby="feed-heading">
              <div className="mb-3 flex items-end justify-between gap-3">
                <h2 id="feed-heading" className="font-serif text-xl font-semibold capitalize text-foreground">
                  {feedTitle}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {feedItems.length.toLocaleString("en-GB")} threads
                </p>
              </div>

              {feedItems.length ? (
                <ul className="space-y-2">
                  {feedItems.map((item) => (
                    <li key={item.id}>
                      <ForumPostRow item={item} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
                  No matching guides. Try another search or{" "}
                  <Link href="/blog" className="font-medium text-primary hover:underline">
                    clear filters
                  </Link>
                  .
                </p>
              )}
            </section>
          </div>

          <div className="lg:sticky lg:top-20 lg:self-start">
            <CommunitySidebar
              categories={categories}
              pageCount={index.meta.pageCount}
              indexedAt={index.meta.indexedAt}
              activeCategory={categoryFilter || undefined}
              sort={sort}
            />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
