"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  INDEX_LETTERS,
  KEYWORD_POSTS_PREVIEW,
  KEYWORDS_PAGE_CAP,
  formatCategoryLabel,
  type IndexLetter,
  type KeywordEntry,
} from "@/lib/blog/shared";

type LetterOrAll = IndexLetter | "ALL";

type KeywordIndexViewProps = {
  letter: LetterOrAll;
  letterCounts: Record<IndexLetter, number>;
  entries: KeywordEntry[];
  initialQuery: string;
  totalKeywords: number;
  pageCount: number;
  ssrFiltered?: KeywordEntry[] | null;
};

function hrefFor(letter: IndexLetter | null, q: string) {
  const params = new URLSearchParams();
  if (letter) params.set("letter", letter);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();
  return qs ? `/blog/index?${qs}` : "/blog/index";
}

export function KeywordIndexView({
  letter,
  letterCounts,
  entries,
  initialQuery,
  totalKeywords,
  pageCount,
  ssrFiltered = null,
}: KeywordIndexViewProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery, letter]);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const filtered = useMemo(() => {
    if (!hydrated && ssrFiltered) return ssrFiltered.slice(0, KEYWORDS_PAGE_CAP);
    const needle = query.trim().toLowerCase();
    const matched = !needle
      ? entries
      : entries.filter(
          (entry) =>
            entry.key.includes(needle) ||
            entry.label.toLowerCase().includes(needle),
        );
    return matched.slice(0, KEYWORDS_PAGE_CAP);
  }, [entries, query, hydrated, ssrFiltered]);

  const matchTotal = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return entries.length;
    return entries.filter(
      (entry) =>
        entry.key.includes(needle) ||
        entry.label.toLowerCase().includes(needle),
    ).length;
  }, [entries, query]);

  const syncQueryToUrl = useCallback(
    (next: string) => {
      const activeLetter = letter === "ALL" ? null : letter;
      // Cross-letter search when typing without a pinned letter.
      const url = hrefFor(activeLetter, next);
      router.replace(url, { scroll: false });
    },
    [letter, router],
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (query.trim() === initialQuery.trim()) return;
      syncQueryToUrl(query);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [query, initialQuery, syncQueryToUrl]);

  const heading =
    letter === "ALL"
      ? `Search: “${query.trim() || "…"}”`
      : letter === "#"
        ? "0–9 & symbols"
        : `Letter ${letter}`;

  return (
    <div>
      <nav className="bp-letter-bar" aria-label="Keyword index letters">
        {INDEX_LETTERS.map((item) => {
          const count = letterCounts[item] ?? 0;
          const active = letter !== "ALL" && item === letter;
          if (count <= 0) {
            return (
              <span
                key={item}
                className="bp-letter is-empty"
                aria-disabled="true"
                title="No keywords"
              >
                {item}
              </span>
            );
          }
          return (
            <Link
              key={item}
              href={hrefFor(item, query)}
              className={`bp-letter${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              aria-label={`Letter ${item}, ${count} keywords`}
            >
              {item}
            </Link>
          );
        })}
      </nav>

      <form
        className="bp-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          syncQueryToUrl(query);
        }}
      >
        <label className="bp-section-label" htmlFor="blog-index-filter">
          Filter keywords
          <input
            id="blog-index-filter"
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Type a keyword, e.g. parking, deposit, eviction…"
            autoComplete="off"
          />
        </label>
        <p className="bp-meta mt-2">
          Showing {filtered.length.toLocaleString("en-GB")}
          {matchTotal > filtered.length
            ? ` of ${matchTotal.toLocaleString("en-GB")}`
            : letter === "ALL"
              ? ""
              : ` of ${entries.length.toLocaleString("en-GB")}`}{" "}
          keywords
          {letter === "ALL" ? " across all letters" : ` under ${letter}`}
          {matchTotal > KEYWORDS_PAGE_CAP ? " (capped; filter to narrow)" : ""}
          {" · "}
          {totalKeywords.toLocaleString("en-GB")} in the full index
          {" · "}
          {pageCount.toLocaleString("en-GB")} situation guides
        </p>
      </form>

      <section
        id={letter === "ALL" ? "letter-all" : `letter-${letter === "#" ? "num" : letter}`}
        aria-labelledby="blog-index-heading"
        className="mt-4"
      >
        <h2
          id="blog-index-heading"
          className="bp-section-label border-b border-[var(--rule)] pb-2"
        >
          {heading}
        </h2>

        {filtered.length === 0 ? (
          <p className="bp-deck py-6">
            No keywords match this filter.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setQuery("");
                syncQueryToUrl("");
              }}
            >
              Clear filter
            </button>
          </p>
        ) : (
          <ul className="bp-index-list">
            {filtered.map((entry) => (
              <li key={entry.key} className="bp-index-entry">
                <div className="bp-index-entry-head">
                  <h3 className="bp-index-term">
                    {entry.label}
                    {letter === "ALL" ? (
                      <span className="bp-meta"> · {entry.letter}</span>
                    ) : null}
                  </h3>
                  <span className="bp-meta">
                    {entry.count.toLocaleString("en-GB")}{" "}
                    {entry.count === 1 ? "guide" : "guides"}
                  </span>
                </div>
                <ul className="bp-index-posts">
                  {entry.posts.slice(0, KEYWORD_POSTS_PREVIEW).map((post) => (
                    <li key={post.id}>
                      <span className="bp-kicker">
                        {formatCategoryLabel(post.category)}
                      </span>{" "}
                      <Link href={post.href}>{post.title}</Link>
                    </li>
                  ))}
                </ul>
                {entry.posts.length > KEYWORD_POSTS_PREVIEW ? (
                  <p className="bp-meta mt-1">
                    +{entry.posts.length - KEYWORD_POSTS_PREVIEW} more guides
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
