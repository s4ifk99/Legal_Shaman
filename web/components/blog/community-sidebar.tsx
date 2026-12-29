import Link from "next/link";
import { formatCategoryLabel } from "@/lib/blog/forum";
import { categoryFlairClass } from "@/lib/blog/forum";

type CategoryRow = { category: string; count: number };

type CommunitySidebarProps = {
  categories: CategoryRow[];
  pageCount: number;
  indexedAt: string | null;
  activeCategory?: string;
  sort?: string;
};

export function CommunitySidebar({
  categories,
  pageCount,
  indexedAt,
  activeCategory,
  sort,
}: CommunitySidebarProps) {
  const sortParam = sort && sort !== "new" ? `&sort=${encodeURIComponent(sort)}` : "";

  return (
    <aside className="space-y-4" aria-label="Community">
      <section className="rounded-lg border border-border/70 bg-card p-4">
        <h2 className="font-serif text-lg font-semibold text-foreground">About this community</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Legal Shaman blog is a feed of UK situation guides: who helps, what to do next, and official
          routes. Signposting only. Not legal advice.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-md bg-muted/50 px-2.5 py-2">
            <dt className="text-muted-foreground">Guides indexed</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {pageCount.toLocaleString("en-GB")}
            </dd>
          </div>
          <div className="rounded-md bg-muted/50 px-2.5 py-2">
            <dt className="text-muted-foreground">Last index</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">
              {indexedAt
                ? new Date(indexedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })
                : "Unknown"}
            </dd>
          </div>
        </dl>
        <Link
          href="/ask-the-shaman"
          className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Ask the Shaman
        </Link>
      </section>

      <section className="rounded-lg border border-border/70 bg-card p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Flairs
        </h2>
        <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {categories.slice(0, 24).map(({ category, count }) => {
            const active = activeCategory?.toLowerCase() === category.toLowerCase();
            return (
              <li key={category}>
                <Link
                  href={`/blog?category=${encodeURIComponent(category)}${sortParam}`}
                  className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${
                    active ? "bg-primary/10 text-primary" : "hover:bg-muted"
                  }`}
                >
                  <span
                    className={`inline-flex max-w-[70%] truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${categoryFlairClass(category)}`}
                  >
                    {formatCategoryLabel(category)}
                  </span>
                  <span className="tabular-nums text-xs text-muted-foreground">{count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-lg border border-border/70 bg-card p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Community rules
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-4 text-sm leading-relaxed text-muted-foreground">
          <li>Guides are general legal information for England and Wales unless a page says otherwise.</li>
          <li>This is not legal advice and does not create a solicitor client relationship.</li>
          <li>Use official links and free help doors named in each guide. Escalate to a solicitor when deadlines or discrimination risk apply.</li>
          <li>
            Canonical articles stay at{" "}
            <code className="text-[11px]">/ask-the-shaman/wiki/…</code>
          </li>
        </ol>
      </section>
    </aside>
  );
}
