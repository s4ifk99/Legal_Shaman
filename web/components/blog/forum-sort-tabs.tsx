import Link from "next/link";
import type { BlogSort } from "@/lib/blog/forum";

type ForumSortTabsProps = {
  sort: BlogSort;
  category?: string;
  q?: string;
};

function hrefFor(sort: BlogSort, category?: string, q?: string) {
  const params = new URLSearchParams();
  if (sort !== "new") params.set("sort", sort);
  if (category) params.set("category", category);
  if (q) params.set("q", q);
  const qs = params.toString();
  return qs ? `/blog?${qs}` : "/blog";
}

export function ForumSortTabs({ sort, category, q }: ForumSortTabsProps) {
  const tabs: Array<{ id: BlogSort; label: string }> = [
    { id: "new", label: "New" },
    { id: "top", label: "Top" },
  ];

  return (
    <nav className="bp-sort" aria-label="Sort discussions">
      {tabs.map((tab) => {
        const active = sort === tab.id;
        return (
          <Link
            key={tab.id}
            href={hrefFor(tab.id, category, q)}
            aria-current={active ? "page" : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
      {category ? (
        <Link href={hrefFor(sort, undefined, q)} className="ml-auto">
          Clear section
        </Link>
      ) : null}
    </nav>
  );
}
