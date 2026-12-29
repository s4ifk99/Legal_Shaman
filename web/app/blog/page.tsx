import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { PaperShell } from "@/components/blog/paper-shell";
import { BlogMasthead } from "@/components/blog/masthead";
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
  listBlogSections,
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
  const categories = listBlogSections(listWikiCategories(), 48);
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
    feedTitle = `Section: ${categoryFilter.replace(/_/g, " ")}`;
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

  const [lead, ...rest] = feedItems;

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <PaperShell>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8">
          <BlogMasthead active="feed" />

          <p className="bp-deck mx-auto mt-4 max-w-3xl text-center">
            Indexed wiki guidance the Ask the Shaman agent cites: situation explainers, who helps,
            and next steps. Your uploaded letters and photos stay private on Your case; they are
            never published here.
          </p>

          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
            <div className="min-w-0">
              <form action="/blog" method="get" className="bp-search">
                {sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
                {categoryFilter ? (
                  <input type="hidden" name="category" value={categoryFilter} />
                ) : null}
                <label className="bp-section-label">
                  Search discussions
                  <input
                    name="q"
                    defaultValue={q}
                    placeholder="e.g. parking fine, deposit, eviction…"
                  />
                </label>
                <button type="submit">Search</button>
              </form>

              <ForumSortTabs sort={sort} category={categoryFilter || undefined} q={q || undefined} />

              <section aria-labelledby="feed-heading" className="mt-4">
                <div className="mb-2 flex items-end justify-between gap-3 border-b border-[var(--rule)] pb-2">
                  <h2 id="feed-heading" className="bp-section-label capitalize">
                    {feedTitle}
                  </h2>
                  <p className="bp-meta text-xs">
                    {feedItems.length.toLocaleString("en-GB")} threads
                  </p>
                </div>

                {feedItems.length ? (
                  <ul className="bp-feed">
                    {lead ? (
                      <li className="bp-lead">
                        <ForumPostRow item={lead} lead />
                      </li>
                    ) : null}
                    {rest.map((item) => (
                      <li key={item.id}>
                        <ForumPostRow item={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="bp-deck py-8 text-center">
                    No matching guides. Try another search or{" "}
                    <Link href="/blog">clear filters</Link>.
                  </p>
                )}
              </section>
            </div>

            <div className="border-t border-[var(--rule-soft)] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0 lg:sticky lg:top-20 lg:self-start">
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
      </PaperShell>
      <Footer />
    </div>
  );
}
