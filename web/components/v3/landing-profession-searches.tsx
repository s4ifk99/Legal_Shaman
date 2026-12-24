"use client";

import Link from "next/link";
import { Scale, Search, Users } from "lucide-react";

import { captureProductEvent } from "@/components/analytics/posthog-provider";
import { JOURNEY_EVENTS } from "@/lib/analytics/journey-events";

type ProfessionChannel = "solicitors" | "barristers" | "mediation";

type ProfessionSearch = {
  id: ProfessionChannel;
  title: string;
  body: string;
  action: string;
  inputName: string;
  placeholder: string;
  submitLabel: string;
  browseHref: string;
  browseLabel: string;
  freeNote: string;
  icon: typeof Search;
};

const PROFESSIONS: ProfessionSearch[] = [
  {
    id: "solicitors",
    title: "Solicitors",
    body: "Search regulated firms and listings by practice area, town, or what you need help with.",
    action: "/search",
    inputName: "q",
    placeholder: "e.g. employment solicitor Leeds",
    submitLabel: "Search solicitors",
    browseHref: "/search",
    browseLabel: "Open solicitor directory",
    freeNote: "Start with free advice above, or Ask the Shaman, before you instruct a firm.",
    icon: Search,
  },
  {
    id: "barristers",
    title: "Barristers",
    body: "Browse verified Direct Access (Public Access) barristers by name, chambers, town, or BSB practice area.",
    action: "/direct-access-barristers",
    inputName: "q",
    placeholder: "e.g. Garden Court, Crime, London",
    submitLabel: "Search barristers",
    browseHref: "/direct-access-barristers",
    browseLabel: "Open Direct Access directory",
    freeNote: "Direct Access is paid help. Pair it with free advice first.",
    icon: Scale,
  },
  {
    id: "mediation",
    title: "Mediation",
    body: "Find family mediation and related listings. Mediators help you agree arrangements without going straight to court.",
    action: "/category/family-mediation",
    inputName: "q",
    placeholder: "e.g. family mediation, children",
    submitLabel: "Search mediation",
    browseHref: "/category/family-mediation",
    browseLabel: "Browse family mediation",
    freeNote: "Check free and legal aid options first. You can also use the Family Mediation Council finder.",
    icon: Users,
  },
];

function trackSearch(channel: ProfessionChannel) {
  captureProductEvent(JOURNEY_EVENTS.landingDirectoryClick, {
    path: "/",
    category: channel,
    channel,
    surface: "profession_search",
  });
}

/**
 * Landing directory: three separate search entry points under the free signpost accordion.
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

      <div className="grid gap-4 md:grid-cols-3 md:gap-5">
        {PROFESSIONS.map((item) => {
          const Icon = item.icon;
          return (
            <section
              key={item.id}
              id={`directory-${item.id}`}
              aria-labelledby={`directory-${item.id}-title`}
              className="flex flex-col rounded-2xl border border-white/40 bg-background/40 p-5 shadow-[0_8px_24px_rgba(20,30,20,0.08)] backdrop-blur-sm transition-all duration-200 hover:bg-background/55 md:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h4
                    id={`directory-${item.id}-title`}
                    className="font-serif text-xl font-semibold text-foreground"
                  >
                    {item.title}
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">{item.body}</p>
                </div>
              </div>

              <form
                className="mt-4 flex flex-1 flex-col gap-3"
                method="get"
                action={item.action}
                onSubmit={() => trackSearch(item.id)}
              >
                <label className="block text-sm">
                  <span className="sr-only">Search {item.title.toLowerCase()}</span>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <input
                      type="search"
                      name={item.inputName}
                      placeholder={item.placeholder}
                      className="h-11 w-full rounded-xl border border-border/70 bg-background/90 pl-9 pr-3 text-sm text-foreground outline-none ring-primary placeholder:text-muted-foreground focus:ring-2"
                    />
                  </div>
                </label>
                <button
                  type="submit"
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md"
                >
                  {item.submitLabel}
                </button>
              </form>

              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{item.freeNote}</p>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                <Link
                  href={item.browseHref}
                  onClick={() => trackSearch(item.id)}
                  className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                >
                  {item.browseLabel}
                </Link>
                {item.id === "mediation" ? (
                  <a
                    href="https://www.familymediationcouncil.org.uk/find-local-mediator/"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackSearch("mediation")}
                    className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    FMC find a mediator
                  </a>
                ) : null}
                {item.id === "solicitors" ? (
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
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
