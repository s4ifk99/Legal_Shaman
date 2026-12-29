"use client";

import { useState } from "react";
import Link from "next/link";
import { KEYWORD_POSTS_PREVIEW, formatCategoryLabel, type KeywordPostRef } from "@/lib/blog/shared";

type KeywordPostsProps = {
  posts: KeywordPostRef[];
};

export function KeywordPosts({ posts }: KeywordPostsProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? posts : posts.slice(0, KEYWORD_POSTS_PREVIEW);
  const remaining = posts.length - KEYWORD_POSTS_PREVIEW;

  return (
    <>
      <ul className="bp-index-posts">
        {visible.map((post) => (
          <li key={post.id}>
            <span className="bp-kicker">{formatCategoryLabel(post.category)}</span>{" "}
            <Link href={post.href}>{post.title}</Link>
          </li>
        ))}
      </ul>
      {remaining > 0 ? (
        <p className="bp-meta mt-1">
          <button
            type="button"
            className="underline"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded
              ? "Show fewer"
              : `Show all ${posts.length.toLocaleString("en-GB")}`}
          </button>
        </p>
      ) : null}
    </>
  );
}
