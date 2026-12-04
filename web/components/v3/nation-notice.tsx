import { nationNotice, type Nation } from "@/lib/cases/nation";

/**
 * Plain notice for users in Scotland or Northern Ireland, where our England &
 * Wales solicitor / legal aid directories don't apply. Renders nothing for
 * England, Wales or an unknown nation.
 */
export function NationNotice({ nation }: { nation: Nation | null | undefined }) {
  const notice = nationNotice(nation);
  if (!notice) return null;
  return (
    <section
      aria-label={notice.heading}
      data-nation-notice={notice.nation}
      className="mt-6 rounded-2xl border-2 border-gold/40 bg-gold/10 p-4 md:p-5"
    >
      <h3 className="font-serif text-xl font-semibold text-foreground">{notice.heading}</h3>
      <p className="mt-2 text-sm leading-relaxed text-foreground/90">{notice.body}</p>
      <ul className="mt-4 space-y-3">
        {notice.links.map((l) => (
          <li key={l.id} className="rounded-2xl border border-gold/25 bg-background/90 px-4 py-3">
            <a
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline underline-offset-2"
            >
              {l.name}
            </a>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{l.blurb}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
