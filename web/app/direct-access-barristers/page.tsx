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
  Scale,
} from "lucide-react";

import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchDirectAccessBarristers } from "@/lib/direct-access/search";
import type { DirectAccessListing } from "@/lib/direct-access/types";

export const metadata: Metadata = {
  title: "Direct Access barristers",
  description:
    "Browse verified Direct Access (Public Access) barristers in England and Wales. Search by name, chambers, town or postcode, and filter by BSB area of practice. Always pair with free advice first.",
  alternates: { canonical: "https://www.legalshaman.com/direct-access-barristers" },
  openGraph: {
    url: "https://www.legalshaman.com/direct-access-barristers",
    title: "Direct Access barristers | Legal Shaman",
  },
};

type PageProps = {
  searchParams?: Promise<{
    q?: string;
    area?: string;
    location?: string;
    litigation?: string;
    page?: string;
  }>;
};

function pageHref(params: {
  q?: string;
  area?: string;
  location?: string;
  litigation?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.area) qs.set("area", params.area);
  if (params.location) qs.set("location", params.location);
  if (params.litigation === "1") qs.set("litigation", "1");
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  const str = qs.toString();
  return `/direct-access-barristers${str ? `?${str}` : ""}`;
}

function BarristerCard({ listing }: { listing: DirectAccessListing }) {
  const chambers = listing.chambers;
  const contactHref =
    chambers.publicAccessUrl || chambers.contactUrl || chambers.website || null;
  const emailHref = chambers.email ? `mailto:${chambers.email}` : null;

  return (
    <li className="rounded-2xl border border-gold/25 bg-card/90 px-4 py-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold text-foreground">
            {listing.name}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[
              listing.dateOfCall ? `Called ${listing.dateOfCall}` : null,
              listing.memberStatus,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {listing.conductOfLitigation ? (
          <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
            Conduct of litigation
          </Badge>
        ) : null}
      </div>

      {listing.areasOfPractice.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {listing.areasOfPractice.map((area) => (
            <span
              key={area}
              className="rounded-md border border-border/70 bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              {area}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 space-y-1.5 text-sm text-foreground/90">
        <p className="font-medium">
          {listing.chambersName}
          {[listing.town, listing.postcode].filter(Boolean).length
            ? ` · ${[listing.town, listing.postcode].filter(Boolean).join(" ")}`
            : ""}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary">
          {listing.phone || chambers.phone ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Phone className="h-3.5 w-3.5" aria-hidden />
              {listing.phone || chambers.phone}
            </span>
          ) : null}
          {emailHref ? (
            <a
              href={emailHref}
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden />
              {chambers.email}
            </a>
          ) : chambers.contactUrl ? (
            <a
              href={chambers.contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden />
              Chambers contact page
            </a>
          ) : null}
          {chambers.website ? (
            <a
              href={chambers.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden />
              Chambers website
            </a>
          ) : null}
          {chambers.publicAccessUrl ? (
            <a
              href={chambers.publicAccessUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              Direct / public access
            </a>
          ) : contactHref && contactHref !== chambers.website ? (
            <a
              href={contactHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              Contact chambers
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export default async function DirectAccessBarristersPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const q = (sp.q || "").trim();
  const area = (sp.area || "").trim();
  const location = (sp.location || "").trim();
  const litigation = sp.litigation === "1";
  const pageParam = Number.parseInt(sp.page || "1", 10);

  const result = searchDirectAccessBarristers({
    q,
    area,
    location,
    conductOfLitigation: litigation ? true : null,
    page: pageParam,
    pageSize: 24,
  });

  const filterBase = { q, area, location, litigation: litigation ? "1" : undefined };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6">
          <Link
            href="/ask-the-shaman"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Ask the Shaman
          </Link>
        </div>

        <header className="mb-8">
          <div className="mb-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Scale className="h-4 w-4 text-primary" aria-hidden />
            England and Wales · BSB Direct Access
          </div>
          <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">
            Direct Access barristers
          </h1>
          <p className="mt-4 max-w-2xl text-muted-foreground leading-relaxed">
            <strong className="font-semibold text-foreground">Direct Access</strong> (also called{" "}
            <strong className="font-semibold text-foreground">Public Access</strong>) means you can
            instruct a barrister without going through a solicitor first, when the barrister and
            chambers accept that kind of work. These listings come from the Bar Standards Board
            register plus live-verified chambers websites (
            {result.meta.barristersCount.toLocaleString("en-GB")} barristers across{" "}
            {result.meta.chambersCount} chambers). This is paid help. Always start with{" "}
            <Link
              href="/ask-the-shaman"
              className="text-primary underline underline-offset-2"
            >
              free advice
            </Link>{" "}
            (for example Citizens Advice or a law centre) before you instruct anyone. Signposting
            only, not a recommendation.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Prefer free or publicly funded help first?{" "}
            <Link href="/ask-the-shaman" className="text-primary underline underline-offset-2">
              Ask the Shaman
            </Link>{" "}
            pairs Direct Access options with free doors for your situation. You can also browse the{" "}
            <a
              href="https://directaccessportal.co.uk/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2"
            >
              Bar Council Direct Access Portal
            </a>
            .
          </p>
        </header>

        <form
          className="mb-8 space-y-4 rounded-2xl border border-border/60 bg-card/80 p-4 md:p-5"
          method="get"
          action="/direct-access-barristers"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-foreground">
                Search name, chambers, town or postcode
              </span>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="e.g. Levitt, Garden Court, EC4"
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
                  placeholder="e.g. London or LS1"
                  className="h-11 pl-9"
                  list="da-towns"
                />
                <datalist id="da-towns">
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
                Area of practice (BSB)
              </span>
              <select
                name="area"
                defaultValue={area}
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none ring-primary focus:ring-2"
              >
                <option value="">All areas</option>
                {result.areasOfPractice.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm text-foreground">
              <input
                type="checkbox"
                name="litigation"
                value="1"
                defaultChecked={litigation}
                className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span>
                Conduct of litigation only{" "}
                <span className="text-muted-foreground">
                  (barristers authorised to conduct litigation)
                </span>
              </span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 px-5">
              Apply filters
            </Button>
            {q || area || location || litigation ? (
              <Button type="button" variant="outline" className="h-11 px-5" asChild>
                <Link href="/direct-access-barristers">Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>

        <p className="mb-4 text-sm text-muted-foreground">
          {result.total === 0
            ? "No barristers match these filters."
            : `Showing ${(result.page - 1) * result.pageSize + 1} to ${Math.min(
                result.page * result.pageSize,
                result.total,
              )} of ${result.total.toLocaleString("en-GB")} Direct Access barristers.`}
        </p>

        <ul className="space-y-3">
          {result.items.map((listing) => (
            <BarristerCard key={listing.id} listing={listing} />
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

        <aside className="mt-10 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed text-muted-foreground">
          <p className="font-medium text-foreground">Before you instruct a barrister</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              Get free advice first via{" "}
              <Link href="/ask-the-shaman" className="text-primary underline underline-offset-2">
                Ask the Shaman
              </Link>
              , Citizens Advice, or a specialist charity.
            </li>
            <li>
              Confirm the barrister still accepts Direct Access / Public Access and check fees with
              chambers clerks.
            </li>
            <li>
              Verify the barrister on the{" "}
              <a
                href="https://www.barstandardsboard.org.uk/for-the-public/search-a-barristers-record.html"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                BSB Barristers&apos; Register
              </a>
              .
            </li>
          </ul>
          <p className="mt-3 text-xs">
            Source: {result.meta.source}. Snapshot generated {result.meta.generatedAt}. Legal Shaman
            does not provide legal advice.
          </p>
        </aside>
      </main>
      <Footer />
    </div>
  );
}
