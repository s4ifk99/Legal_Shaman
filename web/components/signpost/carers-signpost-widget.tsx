"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { carersEmbedFooterLinks } from "@/lib/carers/embed-public-links";
import {
  buildCarersCategories,
  detectCarersRegion,
  type CarersRegion,
} from "@/lib/signpost/carers-categories";
import type { SignpostCategory } from "@/lib/signpost/signpost-categories";
import { SignpostCategoryCard } from "./signpost-category-card";

type CarersSignpostWidgetProps = {
  initialRegion?: string | null;
  initialLocation?: string | null;
  /** From CARERS_HUB_PUBLIC (server). When false, never link draft /carers hub. */
  hubPublic?: boolean;
};

function filterCategories(categories: SignpostCategory[], query: string): SignpostCategory[] {
  const q = query.trim().toLowerCase();
  if (!q) return categories;

  return categories
    .map((category) => {
      const titleMatch = category.title.toLowerCase().includes(q);
      const descriptionMatch = category.description.toLowerCase().includes(q);
      const matchingLinks = category.links.filter(
        (link) =>
          link.label.toLowerCase().includes(q) ||
          link.url.toLowerCase().includes(q) ||
          link.note?.toLowerCase().includes(q),
      );

      if (titleMatch || descriptionMatch) {
        return {
          ...category,
          links: matchingLinks.length > 0 ? matchingLinks : category.links,
        };
      }

      if (matchingLinks.length > 0) {
        return { ...category, links: matchingLinks };
      }

      return null;
    })
    .filter((category): category is SignpostCategory => category !== null);
}

function regionBanner(region: CarersRegion): string | null {
  if (region === "dorset") {
    return "Dorset Council area: Help & Care's Dorset Carer Service is listed first (0303 303 0153). Free help only in this embed.";
  }
  if (region === "bcp") {
    return "BCP area: BCP Carer Support is listed first (01202 128 787). Free help only in this embed.";
  }
  if (region === "both") {
    return "This postcode district spans Dorset Council and BCP (or a neighbour). Both local carer services are listed first. Free help only in this embed.";
  }
  return null;
}

export function CarersSignpostWidget({
  initialRegion = null,
  initialLocation = null,
  hubPublic = false,
}: CarersSignpostWidgetProps) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState(initialLocation?.trim() || "");
  const [askText, setAskText] = useState("");
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  const [askAvailable, setAskAvailable] = useState<boolean | null>(null);

  const region = useMemo(
    () => detectCarersRegion({ region: initialRegion, location: location || initialLocation }),
    [initialRegion, location, initialLocation],
  );
  const categories = useMemo(() => buildCarersCategories(region), [region]);
  const filteredCategories = useMemo(
    () => filterCategories(categories, query),
    [categories, query],
  );
  const footerLinks = useMemo(() => carersEmbedFooterLinks({ hubPublic }), [hubPublic]);
  const isSearching = query.trim().length > 0;
  const banner = regionBanner(region);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/carers/ask")
      .then((res) => res.json())
      .then((data: { available?: boolean }) => {
        if (!cancelled) setAskAvailable(Boolean(data.available));
      })
      .catch(() => {
        if (!cancelled) setAskAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submitAsk() {
    setAskBusy(true);
    setAskError(null);
    setAskReply(null);
    try {
      const res = await fetch("/api/carers/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: askText }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) {
        setAskError(data.error || "Could not get a reply.");
      } else {
        setAskReply(data.reply || "");
      }
    } catch {
      setAskError("Could not reach the carers helper. Try again shortly.");
    } finally {
      setAskBusy(false);
    }
  }

  return (
    <div className="bg-background p-2 sm:p-3">
      <div className="mx-auto flex max-w-3xl flex-col overflow-hidden rounded-xl border-2 border-gold/30 bg-card shadow-lg">
        <header className="border-b border-gold/20 px-4 py-4 text-center md:px-5">
          <h1 className="font-serif text-xl font-bold text-foreground md:text-2xl">
            Legal Shaman Carers Signpost
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Free help for unpaid carers. No paid Case Manager, firm leads or partner upsells.
          </p>
        </header>

        {banner ? (
          <div className="border-b border-gold/20 bg-gold/10 px-4 py-3 text-left text-sm text-foreground md:px-5">
            {banner}
          </div>
        ) : null}

        <div className="space-y-3 border-b border-gold/20 px-4 py-3 md:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search carers topics or services…"
              className="h-10 border-gold/30 bg-background pl-9"
              aria-label="Search carers Signpost categories"
            />
          </div>
          <div>
            <label htmlFor="carers-location" className="sr-only">
              Town or postcode
            </label>
            <Input
              id="carers-location"
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Town or postcode (e.g. Dorchester, Wareham, BH20, DT1)"
              className="h-10 border-gold/30 bg-background"
              aria-label="Town or postcode for local carer routing"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Optional. Dorset Council towns and DT / BH19 / BH20 / BH22 / BH31 districts surface Help
              & Care first. BCP towns and core BH districts surface BCP Carer Support. Ambiguous
              districts show both.
            </p>
          </div>
          {isSearching ? (
            <p className="text-xs text-muted-foreground">
              {filteredCategories.length} categor
              {filteredCategories.length === 1 ? "y" : "ies"} matched
            </p>
          ) : null}
        </div>

        <div className="border-b border-gold/20 px-4 py-3 md:px-5">
          <h2 className="text-sm font-semibold text-foreground">Ask a free carers question</h2>
          {askAvailable === null ? (
            <p className="mt-2 text-xs text-muted-foreground">Checking whether live replies are available…</p>
          ) : askAvailable === false ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Live replies need a server language model. Call Carers UK on 0808 808 7777, or{" "}
              <a
                href="https://www.legalshaman.com/ask-the-shaman"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                sign in to Ask the Shaman
              </a>
              . You can write in any language there once signed in.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-muted-foreground">
                You can write in any language. Service names and phone numbers stay as listed. Free
                signposting only; no account required. Rate limited.
              </p>
              <textarea
                value={askText}
                onChange={(event) => setAskText(event.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="e.g. Opiekuję się mamą. Czy mogę dostać Carer's Allowance?"
                className="mt-2 w-full rounded-md border border-gold/30 bg-background px-3 py-2 text-sm text-foreground"
                aria-label="Carers question in any language"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={askBusy || askText.trim().length < 3}
                  onClick={() => void submitAsk()}
                >
                  {askBusy ? "Thinking…" : "Ask"}
                </Button>
              </div>
              {askReply ? (
                <p className="mt-3 rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-sm text-foreground">
                  {askReply}
                </p>
              ) : null}
              {askError ? <p className="mt-2 text-xs text-destructive">{askError}</p> : null}
            </>
          )}
        </div>

        <div className="max-h-[480px] space-y-2 overflow-y-auto px-3 py-3 md:px-4">
          {filteredCategories.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              No categories matched your search.
            </p>
          ) : (
            filteredCategories.map((category) => (
              <SignpostCategoryCard
                key={category.slug}
                category={category}
                forceOpen={
                  isSearching ||
                  category.slug === "dorset-council-area" ||
                  category.slug === "bcp-area"
                }
              />
            ))
          )}
        </div>

        <footer className="border-t border-gold/20 px-4 py-3 text-center text-sm text-muted-foreground">
          {footerLinks.map((link, index) => (
            <span key={`${link.href}-${link.label}`}>
              {index > 0 ? " · " : null}
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                {link.label}
              </a>
            </span>
          ))}
        </footer>
      </div>
    </div>
  );
}
