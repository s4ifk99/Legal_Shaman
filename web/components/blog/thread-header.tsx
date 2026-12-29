import Link from "next/link";
import { formatCategoryLabel, formatPostedDate } from "@/lib/blog/forum";
import { ShareButton } from "@/components/blog/share-button";

type ThreadHeaderProps = {
  title: string;
  category: string;
  publishedAt: string | null;
  readingMinutes: number;
  shareUrl: string;
  backHref?: string;
  backLabel?: string;
};

export function ThreadHeader({
  title,
  category,
  publishedAt,
  readingMinutes,
  shareUrl,
  backHref = "/blog",
  backLabel = "Back to the edition",
}: ThreadHeaderProps) {
  const dateLabel = formatPostedDate(publishedAt);

  return (
    <header className="bp-thread-head">
      <div className="bp-row bp-row-flush">
        <div
          className="bp-score"
          aria-label={`${readingMinutes} minute read`}
          title="Estimated reading time"
        >
          <span className="bp-score-label">min</span>
          <span className="bp-score-value">{readingMinutes}</span>
        </div>

        <div className="min-w-0 flex-1">
          <Link href={backHref} className="bp-kicker bp-kicker-link">
            {backLabel}
          </Link>

          <p className="bp-kicker bp-kicker-spaced">
            <Link href={`/blog?category=${encodeURIComponent(category)}`}>
              {formatCategoryLabel(category)}
            </Link>
          </p>
          <p className="bp-meta">
            Posted by Legal Shaman
            {dateLabel ? ` · ${dateLabel}` : ""}
          </p>

          <h1 className="bp-headline">{title}</h1>

          <div className="bp-actions">
            <span>{readingMinutes} min read</span>
            <ShareButton title={title} url={shareUrl} />
            <Link href={`/blog?category=${encodeURIComponent(category)}`}>
              More in this section
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
