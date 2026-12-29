import { ForumPostRow } from "@/components/blog/forum-post-row";
import type { BlogFeedItem } from "@/lib/blog/forum";

type RelatedThreadsProps = {
  items: BlogFeedItem[];
  title?: string;
};

export function RelatedThreads({
  items,
  title = "Related discussions",
}: RelatedThreadsProps) {
  if (!items.length) return null;

  return (
    <section className="bp-related" aria-labelledby="related-discussions-heading">
      <h2 id="related-discussions-heading" className="bp-section-label">
        {title}
      </h2>
      <p className="bp-deck">Further reading from the same area of law.</p>
      <ul className="mt-2">
        {items.map((item) => (
          <li key={item.id}>
            <ForumPostRow item={item} compact />
          </li>
        ))}
      </ul>
    </section>
  );
}
