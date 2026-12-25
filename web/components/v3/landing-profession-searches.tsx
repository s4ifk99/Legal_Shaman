"use client";

import Link from "next/link";
import { MapPin, Scale, Search, Stamp, Users } from "lucide-react";
import type { ReactNode } from "react";

import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";
import { BSB_DIRECT_ACCESS_AREAS } from "@/lib/direct-access/bsb-areas";
import { SOLICITOR_DIRECTORY_AREAS } from "@/lib/legal/solicitor-directory-areas";
import { NOTARY_PUBLIC_SERVICES } from "@/lib/notaries-public/services";
import { MEDIATION_DIRECTORY_AREAS } from "@/lib/search/mediation-directory-routes";

type ProfessionChannel = "solicitors" | "barristers" | "mediation" | "notaries";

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
const ctaClass =
  "mt-auto inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md";
const cardClass =
  "flex h-full flex-col rounded-2xl border border-white/40 bg-background/40 p-5 shadow-[0_8px_24px_rgba(20,30,20,0.08)] backdrop-blur-sm transition-all duration-200 hover:bg-background/55 md:p-6";

function ProfessionCard({
  id,
  title,
  body,
  icon,
  children,
}: {
  id: ProfessionChannel;
  title: string;
  body: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={`directory-${id}`} aria-labelledby={`directory-${id}-title`} className={cardClass}>
      <div className="flex min-h-[7.5rem] items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {icon}
        </span>
        <div>
          <h4 id={`directory-${id}-title`} className="font-serif text-xl font-semibold text-foreground">
            {title}
          </h4>
          <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">{body}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function LocationField({ placeholder }: { placeholder: string }) {
  return (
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
          placeholder={placeholder}
          className={fieldWithIconClass}
          autoComplete="address-level2"
        />
      </div>
    </label>
  );
}

/**
 * Landing directory: four matching search cards under the free signpost accordion.
 * 2×2 on desktop so Location + Area controls stay readable; stacks on mobile.
 * Each card uses Location + Area/service, with the submit button aligned at the bottom.
 */
export function LandingProfessionSearches() {
  return (
    <div className="mt-10 space-y-6">
      <div className="text-center">
        <h3 className="font-serif text-2xl font-bold text-foreground drop-shadow-sm md:text-3xl">
          Search solicitors, barristers, mediation, or notaries
        </h3>
        <p className="mt-2 text-sm text-foreground/80 md:text-base">
          Free services stay first above. Use these when you want a paid professional next.
        </p>
      </div>

      <div className="grid items-stretch gap-4 sm:grid-cols-2 md:gap-5">
        <ProfessionCard
          id="solicitors"
          title="Solicitors"
          body="Search regulated firms and listings by town or postcode and area of law."
          icon={<Search className="h-5 w-5" aria-hidden />}
        >
          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/search"
            onSubmit={() => trackSearch("solicitors")}
          >
            <LocationField placeholder="e.g. Leeds or LS1" />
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
            <button type="submit" className={ctaClass}>
              Search solicitors
            </button>
          </form>
          <div className="mt-3 flex min-h-[6.75rem] flex-col">
            <p className="min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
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
          </div>
        </ProfessionCard>

        <ProfessionCard
          id="barristers"
          title="Barristers"
          body="Browse verified Direct Access barristers by location and BSB area of practice."
          icon={<Scale className="h-5 w-5" aria-hidden />}
        >
          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/direct-access-barristers"
            onSubmit={() => trackSearch("barristers")}
          >
            <LocationField placeholder="e.g. London or EC4" />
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
            <button type="submit" className={ctaClass}>
              Search barristers
            </button>
          </form>
          <div className="mt-3 flex min-h-[6.75rem] flex-col">
            <p className="min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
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
          </div>
        </ProfessionCard>

        <ProfessionCard
          id="mediation"
          title="Mediation"
          body="Find mediation by location and type. Start with free schemes, then local listings."
          icon={<Users className="h-5 w-5" aria-hidden />}
        >
          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/mediation"
            onSubmit={() => trackSearch("mediation")}
          >
            <LocationField placeholder="e.g. Birmingham or B15" />
            <label className="block text-sm">
              <span className={labelClass}>Area of law</span>
              <select name="area" className={selectClass} defaultValue="family">
                {MEDIATION_DIRECTORY_AREAS.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={ctaClass}>
              Search mediation
            </button>
          </form>
          <div className="mt-3 flex min-h-[6.75rem] flex-col">
            <p className="min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
              Check free options first: family mediation, Acas, and HMCTS small claims mediation.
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
          </div>
        </ProfessionCard>

        <ProfessionCard
          id="notaries"
          title="Notaries Public"
          body="Find a notary by location and document type. Use official registers until local listings load."
          icon={<Stamp className="h-5 w-5" aria-hidden />}
        >
          <form
            className="mt-4 flex flex-1 flex-col gap-3"
            method="get"
            action="/notaries-public"
            onSubmit={() => trackSearch("notaries")}
          >
            <LocationField placeholder="e.g. Bristol or BS1" />
            <label className="block text-sm">
              <span className={labelClass}>Notarial service</span>
              <select name="service" className={selectClass} defaultValue="">
                <option value="">Any service</option>
                {NOTARY_PUBLIC_SERVICES.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={ctaClass}>
              Search notaries
            </button>
          </form>
          <div className="mt-3 flex min-h-[6.75rem] flex-col">
            <p className="min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
              Faculty Office for England and Wales; Law Societies for Scotland and Northern Ireland.
            </p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
              <Link
                href="/notaries-public"
                onClick={() => trackSearch("notaries")}
                className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
              >
                Open Notaries Public directory
              </Link>
              <a
                href="https://www.facultyoffice.org.uk/notaries/find-a-notary/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackSearch("notaries")}
                className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
              >
                Faculty Office Find a Notary
              </a>
            </div>
          </div>
        </ProfessionCard>
      </div>
    </div>
  );
}
