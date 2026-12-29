import Link from "next/link";
import { Clock } from "lucide-react";
import {
  categoryFlairClass,
  formatCategoryLabel,
  formatPostedDate,
  type BlogFeedItem,
} from "@/lib/blog/forum";
import { ShareButton } from "@/components/blog/share-button";

type ForumPostRowProps = {
  item: BlogFeedItem;
  compact?: boolean;
};

export function ForumPostRow({ item, compact = false }: ForumPostRowProps) {
  const dateLabel = formatPostedDate(item.publishedAt);
  const categoryHref = `/blog?category=${encodeURIComponent(item.category)}`;

  return (
    <article className="flex gap-0 overflow-hidden rounded-lg border border-border/70 bg-card transition-colors hover:border-gold/40">
      <div
        className="flex w-12 shrink-0 flex-col items-center justify-start gap-0.5 border-r border-border/60 bg-muted/40 px-1 py-3 text-center sm:w-14"
        aria-label={`${item.readingMinutes} minute read`}
        title="Estimated reading time"
      >
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          min
        </span>
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {item.score}
        </span>
      </div>

      <div className={`min-w-0 flex-1 ${compact ? "px-3 py-2.5" : "px-3 py-3 sm:px-4"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={categoryHref}
            className={`inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${categoryFlairClass(item.category)}`}
          >
            {formatCategoryLabel(item.category)}
          </Link>
          <p className="text-xs text-muted-foreground">
            Posted by Legal Shaman
            {dateLabel ? ` · ${dateLabel}` : ""}
          </p>
        </div>

        <h2 className={`mt-1.5 font-medium leading-snug text-foreground ${compact ? "text-sm" : "text-base sm:text-[17px]"}`}>
          <Link href={item.href} className="hover:text-primary">
            {item.title}
          </Link>
        </h2>

        {!compact && item.summary ? (
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {item.summary}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-md px-2 py-1">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {item.readingMinutes} min read
          </span>
          <ShareButton title={item.title} url={item.href} />
          <Link
            href={categoryHref}
            className="inline-flex items-center rounded-md px-2 py-1 font-medium hover:bg-muted hover:text-foreground"
          >
            Flair
          </Link>
          <Link
            href={item.href}
            className="inline-flex items-center rounded-md px-2 py-1 font-medium text-primary hover:bg-primary/10"
          >
            Open thread
          </Link>
        </div>
      </div>
    </article>
  );
}
