import Link from "next/link";
import { formatCategoryLabel } from "@/lib/blog/forum";
import { NewsletterSignup } from "@/components/blog/newsletter-signup";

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
  const sections = categories.slice(0, 24);

  return (
    <div>
      <section className="bp-sidebar-block">
        <h2 className="bp-section-label">About this edition</h2>
        <p className="bp-deck mt-2">
          Indexed wiki guidance the Ask the Shaman agent cites: situation explainers, who helps, and
          next steps. Your uploaded letters and photos stay private on Your case. Signposting only;
          not legal advice.
        </p>
        <p className="bp-meta mt-2">
          <Link href="/blog/index">A–Z keyword index</Link>
        </p>
        <dl className="bp-stats mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div>
            <dt>Guides indexed</dt>
            <dd className="bp-stats-value font-semibold tabular-nums">
              {pageCount.toLocaleString("en-GB")}
            </dd>
          </div>
          <div>
            <dt>Last index</dt>
            <dd className="bp-stats-value font-semibold">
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
        <Link href="/ask-the-shaman" className="bp-cta">
          Ask the Shaman
        </Link>
      </section>

      <section className="bp-sidebar-block">
        <NewsletterSignup variant="sidebar" />
      </section>

      <section className="bp-sidebar-block">
        <h2 className="bp-section-label">Sections</h2>
        <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
          {sections.map(({ category, count }) => {
            const active = activeCategory?.toLowerCase() === category.toLowerCase();
            return (
              <li key={category}>
                <Link
                  href={`/blog?category=${encodeURIComponent(category)}${sortParam}`}
                  className={`bp-section-link flex items-baseline justify-between gap-2 text-sm no-underline${active ? " is-active" : ""}`}
                >
                  <span className="bp-kicker">{formatCategoryLabel(category)}</span>
                  <span className="bp-section-count tabular-nums text-xs">{count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="bp-sidebar-block">
        <h2 className="bp-section-label">House rules</h2>
        <ol className="bp-rules mt-3 list-decimal space-y-2 pl-4 text-sm leading-relaxed">
          <li>Guides are general legal information for England and Wales unless a page says otherwise.</li>
          <li>This is not legal advice and does not create a solicitor client relationship.</li>
          <li>
            Use official links and free help doors named in each guide. Escalate to a solicitor when
            deadlines or discrimination risk apply.
          </li>
          <li>
            Canonical articles stay at{" "}
            <code className="text-[11px]">/ask-the-shaman/wiki/…</code>
          </li>
        </ol>
      </section>
    </div>
  );
}
