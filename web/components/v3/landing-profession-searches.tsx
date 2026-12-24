"use client";

import Link from "next/link";
import { MapPin, Scale, Search, Users } from "lucide-react";

import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";
import { BSB_DIRECT_ACCESS_AREAS } from "@/lib/direct-access/bsb-areas";
import { SOLICITOR_DIRECTORY_AREAS } from "@/lib/legal/solicitor-directory-areas";

type ProfessionChannel = "solicitors" | "barristers" | "mediation";

function trackSearch(channel: ProfessionChannel) {
  captureProductEvent(JOURNEY_EVENTS.landingDirectoryClick, {
    path: "/",
    category: channel,
    channel,
    surface: "profession_search",
  });
}

const fieldClass =
  "h-11 w-full rounded-xl border border-border/70 bg-background/90 px-3 text-sm text-foreground outline-none ring-primary placeholder:text-muted-foreground focus:ring-2";
const fieldWithIconClass = `${fieldClass} pl-9`;
const selectClass = `${fieldClass} appearance-none pr-8`;
const labelClass = "mb-1 block text-xs font-medium text-foreground/85";

/**
 * Landing directory: three separate search entry points under the free signpost accordion.
 * Solicitors and barristers: Location + Area of law. Mediation: Location only.
 */
export function LandingProfessionSearches() {
  return (
    <div className="mt-10 space-y-6">
      <div className="text-center">
        <h3 className="font-serif text-2xl font-bold text-foreground drop-shadow-sm md:text-3xl">
          Search solicitors, barristers, or mediation
        </h3>
        <p className="mt-2 text-sm text-foreground/80 md:text-base">
          Free services stay first above. Use these when you want a paid professional next.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3 md:gap-5 md:items-stretch">
        {/* Solicitors: Location + Area of law → /search */}
        <section
          id="directory-solicitors"
          aria-labelledby="directory-solicitors-title"
          className="flex flex-col rounded-2xl border border-white/40 bg-background/40 p-5 shadow-[0_8px_24px_rgba(20,30,20,0.08)] backdrop-blur-sm transition-all duration-200 hover:bg-background/55 md:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Search className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h4
                id="directory-solicitors-title"
                className="font-serif text-xl font-semibold text-foreground"
              >
                Solicitors
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">
                Search regulated firms and listings by town or postcode and area of law.
              </p>
            </div>
          </div>

          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/search"
            onSubmit={() => trackSearch("solicitors")}
          >
            <label className="block text-sm">
              <span className={labelClass}>Location</span>
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  name="location"
                  placeholder="e.g. Leeds or LS1"
                  className={fieldWithIconClass}
                  autoComplete="address-level2"
                />
              </div>
            </label>
            <label className="block text-sm">
              <span className={labelClass}>Area of law</span>
              <select name="practiceArea" className={selectClass} defaultValue="">
                <option value="">Any area</option>
                {SOLICITOR_DIRECTORY_AREAS.map((area) => (
                  <option key={area.slug} value={area.slug}>
                    {area.displayName}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="mt-auto inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md"
            >
              Search solicitors
            </button>
          </form>

          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Start with free advice above, or Ask the Shaman, before you instruct a firm.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <Link
              href="/search"
              onClick={() => trackSearch("solicitors")}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Open solicitor directory
            </Link>
            <Link
              href="/ask-the-shaman?guided=1"
              onClick={() =>
                captureProductEvent(JOURNEY_EVENTS.landingCtaAsk, {
                  path: "/",
                  cta: "directory_solicitors",
                })
              }
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Ask the Shaman instead
            </Link>
          </div>
        </section>

        {/* Barristers: Location + Area of law (BSB 28) → /direct-access-barristers */}
        <section
          id="directory-barristers"
          aria-labelledby="directory-barristers-title"
          className="flex flex-col rounded-2xl border border-white/40 bg-background/40 p-5 shadow-[0_8px_24px_rgba(20,30,20,0.08)] backdrop-blur-sm transition-all duration-200 hover:bg-background/55 md:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Scale className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h4
                id="directory-barristers-title"
                className="font-serif text-xl font-semibold text-foreground"
              >
                Barristers
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">
                Browse verified Direct Access (Public Access) barristers by location and BSB
                area of practice.
              </p>
            </div>
          </div>

          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/direct-access-barristers"
            onSubmit={() => trackSearch("barristers")}
          >
            <label className="block text-sm">
              <span className={labelClass}>Location</span>
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  name="location"
                  placeholder="e.g. London or EC4"
                  className={fieldWithIconClass}
                  autoComplete="address-level2"
                />
              </div>
            </label>
            <label className="block text-sm">
              <span className={labelClass}>Area of law</span>
              <select name="area" className={selectClass} defaultValue="">
                <option value="">Any area</option>
                {BSB_DIRECT_ACCESS_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="mt-auto inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md"
            >
              Search barristers
            </button>
          </form>

          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Direct Access is paid help. Pair it with free advice first.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <Link
              href="/direct-access-barristers"
              onClick={() => trackSearch("barristers")}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Open Direct Access directory
            </Link>
          </div>
        </section>

        {/* Mediation: Location → /category/family-mediation */}
        <section
          id="directory-mediation"
          aria-labelledby="directory-mediation-title"
          className="flex flex-col rounded-2xl border border-white/40 bg-background/40 p-5 shadow-[0_8px_24px_rgba(20,30,20,0.08)] backdrop-blur-sm transition-all duration-200 hover:bg-background/55 md:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Users className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h4
                id="directory-mediation-title"
                className="font-serif text-xl font-semibold text-foreground"
              >
                Mediation
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">
                Find family mediation near you. Mediators help you agree arrangements without
                going straight to court.
              </p>
            </div>
          </div>

          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/category/family-mediation"
            onSubmit={() => trackSearch("mediation")}
          >
            <label className="block text-sm">
              <span className={labelClass}>Location</span>
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  name="location"
                  placeholder="e.g. Birmingham or B15"
                  className={fieldWithIconClass}
                  autoComplete="address-level2"
                />
              </div>
            </label>
            {/* Spacer so the submit button aligns with the other cards on desktop */}
            <div className="hidden min-h-[4.25rem] md:block" aria-hidden />
            <button
              type="submit"
              className="mt-auto inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md"
            >
              Search mediation
            </button>
          </form>

          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Check free and legal aid options first. You can also use the Family Mediation Council
            finder.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <Link
              href="/category/family-mediation"
              onClick={() => trackSearch("mediation")}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Browse family mediation
            </Link>
            <a
              href="https://www.familymediationcouncil.org.uk/find-local-mediator/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackSearch("mediation")}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            >
              FMC find a mediator
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
