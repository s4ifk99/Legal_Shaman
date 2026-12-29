import Link from "next/link";
import {
  formatCategoryLabel,
  formatPostedDate,
  type BlogFeedItem,
} from "@/lib/blog/forum";
import { ShareButton } from "@/components/blog/share-button";

type ForumPostRowProps = {
  item: BlogFeedItem;
  compact?: boolean;
  lead?: boolean;
};

export function ForumPostRow({ item, compact = false, lead = false }: ForumPostRowProps) {
  const dateLabel = formatPostedDate(item.publishedAt);
  const categoryHref = `/blog?category=${encodeURIComponent(item.category)}`;

  return (
    <article className={`bp-row ${lead ? "bp-lead-inner" : ""}`}>
      <div
        className="bp-score"
        aria-label={`${item.readingMinutes} minute read`}
        title="Estimated reading time"
      >
        <span className="bp-score-label">min</span>
        <span className="bp-score-value">{item.score}</span>
      </div>

      <div className="min-w-0 flex-1">
        <p className="bp-kicker">
          <Link href={categoryHref}>{formatCategoryLabel(item.category)}</Link>
        </p>
        <p className="bp-meta">
          Posted by Legal Shaman
          {dateLabel ? ` · ${dateLabel}` : ""}
        </p>

        <h2 className={`bp-headline ${compact ? "bp-headline-compact" : ""}`}>
          <Link href={item.href}>{item.title}</Link>
        </h2>

        {!compact && item.summary ? (
          <p className={`bp-deck ${lead ? "line-clamp-4" : "line-clamp-2"}`}>
            {item.summary}
          </p>
        ) : null}

        <div className="bp-actions">
          <span>{item.readingMinutes} min read</span>
          <ShareButton title={item.title} url={item.href} />
          <Link href={item.href}>Open thread</Link>
        </div>
      </div>
    </article>
  );
}
