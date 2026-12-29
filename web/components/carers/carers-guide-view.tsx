import Link from "next/link";
import { renderWikiInline } from "@/lib/wiki/render-inline";
import type { CarersDraftPage } from "@/lib/carers/drafts";

function Bullets({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground">
      {items.map((item) => (
        <li key={item.slice(0, 80)}>{renderWikiInline(item)}</li>
      ))}
    </ul>
  );
}

export function CarersGuideView({
  page,
  previewQuery,
}: {
  page: CarersDraftPage;
  previewQuery: string;
}) {
  const q = previewQuery ? `?preview=${encodeURIComponent(previewQuery)}` : "?preview=1";

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <p className="text-xs uppercase tracking-wide text-gold">Draft guide · carers hub</p>
        <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">{page.title}</h1>
        <p className="text-sm text-muted-foreground">
          Signposting for England and Wales. Not legal advice.{" "}
          <Link href={`/carers${q}`} className="font-medium text-primary hover:underline">
            Back to carers hub
          </Link>
        </p>
      </header>

      <section>
        <h2 className="font-serif text-xl font-semibold text-foreground">Summary</h2>
        <p className="mt-3 text-sm leading-relaxed text-foreground">{renderWikiInline(page.summaryBody)}</p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-foreground">Key information</h2>
        <Bullets items={page.keyInformation} />
      </section>

      {page.lawSection ? (
        <section>
          <h2 className="font-serif text-xl font-semibold text-foreground">{page.lawSection.title}</h2>
          <Bullets items={page.lawSection.bullets} />
        </section>
      ) : null}

      <section>
        <h2 className="font-serif text-xl font-semibold text-foreground">Practical guidance</h2>
        <Bullets items={page.practicalGuidance} />
      </section>

      {page.faq.length ? (
        <section>
          <h2 className="font-serif text-xl font-semibold text-foreground">FAQ</h2>
          <dl className="mt-4 space-y-4">
            {page.faq.map((item) => (
              <div key={item.q}>
                <dt className="font-medium text-foreground">{item.q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {renderWikiInline(item.a)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {page.checkedOn ? (
        <section>
          <h2 className="font-serif text-xl font-semibold text-foreground">Checked on</h2>
          <Bullets items={page.checkedOn} />
        </section>
      ) : null}

      {page.sources.length ? (
        <section>
          <h2 className="font-serif text-xl font-semibold text-foreground">Sources</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
            {page.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-gold underline underline-offset-2 hover:text-foreground"
                >
                  {source.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-lg border border-gold/30 bg-card px-4 py-4 text-sm text-muted-foreground">
        This page is a draft preview for the carers hub demo and is not yet in the public wiki index.
        For a free multilingual carers question (no account), use the carers embed Q&A box. Ask the
        Shaman also mirrors your message language after you sign in.
      </section>
    </article>
  );
}
