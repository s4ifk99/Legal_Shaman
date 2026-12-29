type BlogSearchProps = {
  q?: string;
  sort?: string;
  category?: string;
  /** Visually hidden label text (still announced). */
  label?: string;
};

export function BlogSearch({
  q = "",
  sort,
  category,
  label = "Search discussions",
}: BlogSearchProps) {
  return (
    <form action="/blog" method="get" className="bp-search bp-search-compact" role="search">
      {sort && sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
      {category ? <input type="hidden" name="category" value={category} /> : null}
      <label className="bp-search-field">
        <span className="sr-only">{label}</span>
        <input
          name="q"
          defaultValue={q}
          placeholder="Search discussions…"
          autoComplete="off"
        />
        <button type="submit" aria-label="Search">
          Search
        </button>
      </label>
    </form>
  );
}
