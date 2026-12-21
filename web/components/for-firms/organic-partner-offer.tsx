"use client";

import { useState } from "react";
import {
  ORGANIC_PARTNER_PRACTICE_AREAS,
  ORGANIC_PARTNER_PRICE_LABEL,
} from "@/lib/organic-partners/config";

export function OrganicPartnerOffer() {
  const [firmName, setFirmName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [locations, setLocations] = useState("");
  const [areas, setAreas] = useState<string[]>(["employment"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleArea(area: string) {
    setAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  }

  async function startCheckout(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/organic-partners/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firmName,
          contactName: contactName || null,
          contactEmail,
          website: website || null,
          phone: phone || null,
          practiceAreas: areas,
          locationsCovered: locations
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !data.url) {
        setError(
          data.error === "billing_not_configured"
            ? "Checkout is not configured yet. Email questions@legalshaman.com."
            : data.error || "Checkout failed",
        );
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Checkout failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="relative py-12 md:py-16">
      <div className="relative mx-auto max-w-4xl px-4">
        <p className="text-sm font-medium text-gold">Primary offer</p>
        <h2 className="mt-2 font-serif text-2xl font-bold text-foreground md:text-3xl">
          Organic referral partner listing
        </h2>
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          A 12 month listing for law firms and advice partners. When Matching Help finds your
          practice areas and locations, Legal Shaman may direct that visitor toward your team.
          Listings are labelled as organic referral partners. Not sponsored ranking above free help.
        </p>

        <ul className="mt-6 max-w-2xl space-y-3 text-muted-foreground">
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
            <span>
              Reach people who already came to Legal Shaman looking for a next step, then matched
              your areas and locations.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
            <span>
              Free help and legal aid still come first. Your listing sits after those doors, clearly
              labelled so the person knows who you are.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
            <span>
              You set the practice areas and places you cover. Matching Help only surfaces you when
              the matter fits.
            </span>
          </li>
        </ul>

        <p className="mt-6 text-lg font-medium text-foreground">{ORGANIC_PARTNER_PRICE_LABEL}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          £299 ex VAT, plus 20% VAT (£358.80 total). Stripe Checkout collects your business name,
          billing address and VAT number, and emails a VAT invoice.
        </p>

        <form
          onSubmit={(e) => void startCheckout(e)}
          className="mt-8 space-y-4 rounded-2xl border-2 border-gold/30 bg-card p-6"
        >
          <label className="block text-sm">
            Firm or organisation name
            <input
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
              value={firmName}
              onChange={(e) => setFirmName(e.target.value)}
              required
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              Contact name
              <input
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Contact email
              <input
                type="email"
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                required
              />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              Website
              <input
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://"
              />
            </label>
            <label className="block text-sm">
              Phone
              <input
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
          </div>
          <fieldset className="text-sm">
            <legend className="mb-2">Practice areas</legend>
            <div className="flex flex-wrap gap-2">
              {ORGANIC_PARTNER_PRACTICE_AREAS.map((a) => (
                <label
                  key={a}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1"
                >
                  <input
                    type="checkbox"
                    checked={areas.includes(a)}
                    onChange={() => toggleArea(a)}
                  />
                  {a.replace(/_/g, " ")}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm">
            Locations covered (comma separated towns, regions or nations)
            <input
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
              value={locations}
              onChange={(e) => setLocations(e.target.value)}
              placeholder="Leeds, West Yorkshire, england"
            />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? "Opening Checkout…" : `Pay ${ORGANIC_PARTNER_PRICE_LABEL} with Stripe`}
          </button>
          <p className="text-xs text-muted-foreground">
            Prefer an invoice (card or bank transfer)? Email{" "}
            <a href="mailto:questions@legalshaman.com" className="text-primary underline">
              questions@legalshaman.com
            </a>
            .
          </p>
        </form>
      </div>
    </section>
  );
}
