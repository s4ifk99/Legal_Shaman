import Link from "next/link";
import {
  categoryFlairClass,
  formatCategoryLabel,
  formatPostedDate,
} from "@/lib/blog/forum";
import { ShareButton } from "@/components/blog/share-button";
import { Clock } from "lucide-react";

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
  backLabel = "Back to blog feed",
}: ThreadHeaderProps) {
  const dateLabel = formatPostedDate(publishedAt);

  return (
    <header className="rounded-lg border border-border/70 bg-card">
      <div className="flex">
        <div
          className="flex w-12 shrink-0 flex-col items-center justify-start gap-0.5 border-r border-border/60 bg-muted/40 px-1 py-4 text-center sm:w-14"
          aria-label={`${readingMinutes} minute read`}
          title="Estimated reading time"
        >
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            min
          </span>
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {readingMinutes}
          </span>
        </div>

        <div className="min-w-0 flex-1 px-4 py-4 sm:px-5">
          <Link
            href={backHref}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            ← {backLabel}
          </Link>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={`/blog?category=${encodeURIComponent(category)}`}
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${categoryFlairClass(category)}`}
            >
              {formatCategoryLabel(category)}
            </Link>
            <p className="text-xs text-muted-foreground">
              Posted by Legal Shaman
              {dateLabel ? ` · ${dateLabel}` : ""}
            </p>
          </div>

          <h1 className="mt-2 font-serif text-2xl font-bold leading-tight text-foreground md:text-3xl">
            {title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-md px-2 py-1">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              {readingMinutes} min read
            </span>
            <ShareButton title={title} url={shareUrl} />
            <Link
              href={`/blog?category=${encodeURIComponent(category)}`}
              className="inline-flex items-center rounded-md px-2 py-1 font-medium hover:bg-muted hover:text-foreground"
            >
              More in flair
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
