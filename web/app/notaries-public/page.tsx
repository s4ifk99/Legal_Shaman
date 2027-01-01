import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  Search,
  Stamp,
} from "lucide-react";

import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOTARY_OFFICIAL_REGISTERS } from "@/lib/notaries-public/registers";
import {
  NOTARY_PUBLIC_SERVICES,
  notaryPublicServiceLabel,
  parseNotaryPublicService,
} from "@/lib/notaries-public/services";
import { searchNotariesPublic } from "@/lib/notaries-public/search";
import type { NotaryPublicListing } from "@/lib/notaries-public/types";

export const metadata: Metadata = {
  title: "Notaries Public",
  description:
    "Find a Notary Public in the UK. Search local listings when available, and use official Faculty Office, Law Society of Scotland, and Law Society of Northern Ireland registers, plus FCDO apostille guidance.",
  alternates: { canonical: "https://www.legalshaman.com/notaries-public" },
  openGraph: {
    url: "https://www.legalshaman.com/notaries-public",
    title: "Notaries Public | Legal Shaman",
  },
};

type PageProps = {
  searchParams?: Promise<{
    q?: string;
    service?: string;
    location?: string;
    page?: string;
  }>;
};

function pageHref(params: {
  q?: string;
  service?: string;
  location?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.service) qs.set("service", params.service);
  if (params.location) qs.set("location", params.location);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  const str = qs.toString();
  return `/notaries-public${str ? `?${str}` : ""}`;
}

function NotaryCard({ listing }: { listing: NotaryPublicListing }) {
  const emailHref = listing.email ? `mailto:${listing.email}` : null;

  return (
    <li className="rounded-2xl border border-gold/25 bg-card/90 px-4 py-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold text-foreground">
            {listing.name}
          </h2>
          {listing.practiceName ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{listing.practiceName}</p>
          ) : null}
        </div>
        {listing.jurisdiction ? (
          <span className="rounded-md border border-border/70 bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground">
            {listing.jurisdiction}
          </span>
        ) : null}
      </div>

      {listing.services.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {listing.services.map((service) => (
            <span
              key={service}
              className="rounded-md border border-border/70 bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              {notaryPublicServiceLabel(service) || service}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 space-y-1.5 text-sm text-foreground/90">
        <p className="font-medium">
          {[listing.town, listing.postcode].filter(Boolean).join(" ") || "Location not listed"}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
          {listing.phone ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Phone className="h-3.5 w-3.5" aria-hidden />
              {listing.phone}
            </span>
          ) : null}
          {emailHref ? (
            <a
              href={emailHref}
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden />
              {listing.email}
            </a>
          ) : null}
          {listing.website ? (
            <a
              href={listing.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden />
              Website
            </a>
          ) : null}
        </div>
        {listing.notes ? (
          <p className="text-xs text-muted-foreground">{listing.notes}</p>
        ) : null}
      </div>
    </li>
  );
}

function OfficialRegistersPanel() {
  return (
    <aside className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed text-muted-foreground md:p-5">
      <p className="font-medium text-foreground">Official registers (use these now)</p>
      <p className="mt-2">
        Until the Faculty Office practising notaries spreadsheet is loaded here, use the official
        nation registers. Signposting only, not a recommendation.
      </p>
      <ul className="mt-4 space-y-3">
        {NOTARY_OFFICIAL_REGISTERS.map((reg) => (
          <li key={reg.id} className="rounded-xl border border-border/50 bg-background/70 px-3 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {reg.jurisdiction}
            </p>
            <a
              href={reg.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-2"
            >
              {reg.label}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
            <p className="mt-1 text-xs text-muted-foreground">{reg.note}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}

export default async function NotariesPublicPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const q = (sp.q || "").trim();
  const service = parseNotaryPublicService(sp.service);
  const location = (sp.location || "").trim();
  const pageParam = Number.parseInt(sp.page || "1", 10);

  const result = searchNotariesPublic({
    q,
    service: service || undefined,
    location,
    page: pageParam,
    pageSize: 24,
  });

  const filterBase = { q, service: service || undefined, location };
  const awaitingImport = !result.hasLocalListings;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Directory by area
          </Link>
        </div>

        <header className="mb-8">
          <div className="mb-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Stamp className="h-4 w-4 text-primary" aria-hidden />
            UK · Notaries Public
          </div>
          <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">
            Notaries Public
          </h1>
          <p className="mt-4 max-w-2xl text-muted-foreground leading-relaxed">
            A <strong className="font-semibold text-foreground">Notary Public</strong> authenticates
            documents for use at home or overseas (for example powers of attorney, affidavits, and
            papers that later need an{" "}
            <strong className="font-semibold text-foreground">apostille</strong>). Regulation differs
            by nation: the Faculty Office for England and Wales, the Law Society of Scotland for
            Scotland, and the Law Society of Northern Ireland for Northern Ireland. This is paid
            help. Start with{" "}
            <Link href="/ask-the-shaman" className="text-primary underline underline-offset-2">
              Ask the Shaman
            </Link>{" "}
            if you need free signposting first.
          </p>
        </header>

        <form
          className="mb-8 space-y-4 rounded-2xl border border-border/60 bg-card/80 p-4 md:p-5"
          method="get"
          action="/notaries-public"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Search name, practice, town or postcode
              </span>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="e.g. Leeds or LS1"
                  className="h-11 pl-9"
                />
              </div>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Location (town or postcode)
              </span>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="location"
                  defaultValue={location}
                  placeholder="e.g. Manchester or M1"
                  className="h-11 pl-9"
                  list="notary-towns"
                />
                <datalist id="notary-towns">
                  {result.towns.map((town) => (
                    <option key={town} value={town} />
                  ))}
                </datalist>
              </div>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Notarial service / document type
              </span>
              <select
                name="service"
                defaultValue={service}
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none ring-primary focus:ring-2"
              >
                <option value="">Any service</option>
                {NOTARY_PUBLIC_SERVICES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <Button type="submit" className="h-11 px-5">
                Apply filters
              </Button>
              {q || service || location ? (
                <Button type="button" variant="outline" className="h-11 px-5" asChild>
                  <Link href="/notaries-public">Clear</Link>
                </Button>
              ) : null}
            </div>
          </div>
        </form>

        {awaitingImport ? (
          <div className="mb-8 space-y-4">
            <div className="rounded-2xl border border-border/60 bg-card/70 px-4 py-4 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Local directory ready for Faculty Office data</p>
              <p className="mt-2 leading-relaxed">
                Search filters above are live. Local notary listings will appear here once the Faculty
                Office 2025/2026 practising notaries spreadsheet is imported into{" "}
                <code className="rounded bg-muted px-1 py-0.5 text-xs">notaries-public.json</code>.
                Until then, use the official registers below. We do not invent placeholder names.
              </p>
              {(q || service || location) && (
                <p className="mt-2 text-xs">
                  Your filters (
                  {[
                    q ? `search “${q}”` : null,
                    location ? `location “${location}”` : null,
                    service ? notaryPublicServiceLabel(service) : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  ) will apply as soon as listings are loaded.
                </p>
              )}
            </div>
            <OfficialRegistersPanel />
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted-foreground">
              {result.total === 0
                ? "No notaries match these filters."
                : `Showing ${(result.page - 1) * result.pageSize + 1} to ${Math.min(
                    result.page * result.pageSize,
                    result.total,
                  )} of ${result.total.toLocaleString("en-GB")} Notaries Public.`}
            </p>

            <ul className="space-y-3">
              {result.items.map((listing) => (
                <NotaryCard key={listing.id} listing={listing} />
              ))}
            </ul>

            {result.totalPages > 1 ? (
              <nav
                className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-6"
                aria-label="Pagination"
              >
                <p className="text-sm text-muted-foreground">
                  Page {result.page} of {result.totalPages}
                </p>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Button variant="outline" asChild>
                      <Link href={pageHref({ ...filterBase, page: result.page - 1 })}>
                        Previous
                      </Link>
                    </Button>
                  ) : null}
                  {result.page < result.totalPages ? (
                    <Button variant="outline" asChild>
                      <Link href={pageHref({ ...filterBase, page: result.page + 1 })}>
                        Next
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </nav>
            ) : null}

            <div className="mt-10">
              <OfficialRegistersPanel />
            </div>
          </>
        )}

        <aside className="mt-10 rounded-2xl border border-border/60 bg-card/70 p-4 text-sm leading-relaxed text-muted-foreground">
          <p className="font-medium text-foreground">Before you instruct a notary</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              Confirm exactly what the receiving organisation needs: certified copy, notary, solicitor,
              or apostille.
            </li>
            <li>
              For overseas use, check{" "}
              <a
                href="https://www.gov.uk/get-document-legalised"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                GOV.UK legalisation
              </a>{" "}
              after notarisation when an apostille is required.
            </li>
            <li>
              Verify the notary on the official register for your nation before paying fees.
            </li>
          </ul>
          <p className="mt-3 text-xs">
            Source: {result.meta.source}
            {result.meta.generatedAt ? `. Snapshot generated ${result.meta.generatedAt}.` : "."} Legal
            Shaman does not provide legal advice.
          </p>
        </aside>
      </main>
      <Footer />
    </div>
  );
}
