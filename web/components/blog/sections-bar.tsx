import Link from "next/link";
import { formatCategoryLabel } from "@/lib/blog/shared";

export type BlogSectionRow = { category: string; count: number };

type SectionsBarProps = {
  sections: BlogSectionRow[];
  /** Active category slug/name (case-insensitive). Empty = All. */
  activeCategory?: string;
  sort?: string;
};

function hrefFor(category: string | null, sort?: string) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (sort && sort !== "new") params.set("sort", sort);
  const qs = params.toString();
  return qs ? `/blog?${qs}` : "/blog";
}

export function SectionsBar({ sections, activeCategory, sort }: SectionsBarProps) {
  const active = (activeCategory || "").trim().toLowerCase();
  const rows = sections.slice(0, 24);

  return (
    <nav className="bp-sections-bar" aria-label="Blog sections">
      <ul className="bp-sections-track">
        <li>
          <Link
            href={hrefFor(null, sort)}
            className={!active ? "is-active" : undefined}
            aria-current={!active ? "page" : undefined}
          >
            All
          </Link>
        </li>
        {rows.map(({ category }) => {
          const isActive = active === category.toLowerCase();
          return (
            <li key={category}>
              <Link
                href={hrefFor(category, sort)}
                className={isActive ? "is-active" : undefined}
                aria-current={isActive ? "page" : undefined}
              >
                {formatCategoryLabel(category)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
