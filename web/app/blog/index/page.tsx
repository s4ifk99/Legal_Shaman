import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { PaperShell } from "@/components/blog/paper-shell";
import { BlogMasthead } from "@/components/blog/masthead";
import { CommunitySidebar } from "@/components/blog/community-sidebar";
import { KeywordIndexView } from "@/components/blog/keyword-index-view";
import { getWikiIndex } from "@/lib/wiki/load-index";
import { listWikiCategories } from "@/lib/wiki/search";
import { listBlogSections } from "@/lib/blog/forum";
import {
  filterKeywords,
  getKeywordIndex,
  parseIndexLetter,
  type IndexLetter,
  type KeywordEntry,
} from "@/lib/blog/keyword-index";

type PageProps = {
  searchParams: Promise<{ q?: string; letter?: string }>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const letter = parseIndexLetter(sp.letter);
  const q = (sp.q || "").trim();
  const title = q
    ? `Blog index: “${q}”`
    : letter
      ? `Blog index: ${letter === "#" ? "0–9" : letter}`
      : "Blog index: A–Z keywords";
  const description = q
    ? `Keyword index for Legal Shaman blog guides matching “${q}”. Signposting only, not legal advice.`
    : "A–Z keyword index of Legal Shaman situation guides. Find topics by keyword, then open the matching threads. Signposting only, not legal advice.";
  return {
    title,
    description,
    alternates: { canonical: "/blog/index" },
  };
}

function allEntries(snapshot: ReturnType<typeof getKeywordIndex>): KeywordEntry[] {
  const rows: KeywordEntry[] = [];
  for (const letter of snapshot.letters) {
    rows.push(...snapshot.entriesByLetter[letter]);
  }
  return rows;
}

export default async function BlogKeywordIndexPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const q = (sp.q || "").trim();
  const requested = parseIndexLetter(sp.letter);
  const snapshot = getKeywordIndex();

  const crossLetterSearch = Boolean(q) && !requested;
  // Default to letter A unless ?letter= or a cross-letter ?q= search is given.
  const letter: IndexLetter | "ALL" = crossLetterSearch
    ? "ALL"
    : (requested ?? "A");

  const baseEntries =
    letter === "ALL" ? allEntries(snapshot) : (snapshot.entriesByLetter[letter] ?? []);

  const index = getWikiIndex();
  const categories = listBlogSections(listWikiCategories(), 48);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <PaperShell>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8">
          <BlogMasthead subtitle="Index" active="index" />

          <p className="bp-deck mx-auto mt-4 max-w-3xl text-center">
            Newspaper style A–Z of keywords drawn from situation guide titles, sections, and related
            topics. Directory and Reference bulk pages are left out. Signposting only; not legal advice.
          </p>

          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
            <div className="min-w-0">
              <KeywordIndexView
                letter={letter}
                letterCounts={snapshot.letterCounts}
                entries={baseEntries}
                initialQuery={q}
                totalKeywords={snapshot.keywordCount}
                pageCount={snapshot.pageCount}
                // Seed SSR HTML with the filtered list for shareable ?q= URLs.
                ssrFiltered={q ? filterKeywords(baseEntries, q) : null}
              />
            </div>

            <div className="border-t border-[var(--rule-soft)] pt-4 lg:sticky lg:top-20 lg:self-start lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <CommunitySidebar
                categories={categories}
                pageCount={index.meta.pageCount}
                indexedAt={index.meta.indexedAt}
              />
            </div>
          </div>
        </main>
      </PaperShell>
      <Footer />
    </div>
  );
}
