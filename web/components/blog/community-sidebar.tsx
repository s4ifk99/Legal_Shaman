import Link from "next/link";
import { NewsletterSignup } from "@/components/blog/newsletter-signup";

type CommunitySidebarProps = {
  pageCount: number;
  indexedAt: string | null;
};

export function CommunitySidebar({ pageCount, indexedAt }: CommunitySidebarProps) {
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
