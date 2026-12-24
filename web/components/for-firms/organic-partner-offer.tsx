"use client";

import { useState } from "react";
import {
  DEFAULT_FIRM_PLAN,
  FIRM_CHECKOUT_PLANS,
  FIRM_PLAN_META,
  ORGANIC_PARTNER_PRACTICE_AREAS,
  type FirmPlanId,
} from "@/lib/organic-partners/config";

export function OrganicPartnerOffer() {
  const [firmName, setFirmName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [locations, setLocations] = useState("");
  const [areas, setAreas] = useState<string[]>(["employment"]);
  const [plan, setPlan] = useState<FirmPlanId>(DEFAULT_FIRM_PLAN);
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
          plan,
          practiceAreas: areas,
          locationsCovered: locations
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = (await r.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        message?: string;
      };
      if (!r.ok || !data.url) {
        setError(
          data.error === "billing_not_configured"
            ? data.message ||
                "Checkout is not configured yet. Email questions@legalshaman.com."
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

  const selected = FIRM_PLAN_META[plan];

  return (
    <section className="relative border-t-2 border-gold/30 py-12 md:py-16">
      <div className="relative mx-auto max-w-4xl px-4">
        <h2 className="font-serif text-2xl font-bold text-foreground">
          Organic referral partner listing
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Recurring Stripe Billing for law firms and advice partners. When Matching Help finds your
          practice areas and locations, we may send traffic your way. Listings are labelled as
          organic referral partners. Not sponsored ranking above free help.
        </p>
        <p className="mt-3 text-lg font-medium text-foreground">
          {selected.label}: {selected.priceLabel}
        </p>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{selected.blurb}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Default plan is Organic Leads (12 months) at £299 / year ex VAT: purely organic leads,
          not targeted campaigns or featured placement. Stripe Hosted Checkout opens a subscription.
        </p>

        <form
          onSubmit={(e) => void startCheckout(e)}
          className="mt-8 space-y-4 rounded-2xl border-2 border-gold/30 bg-card p-6"
        >
          <fieldset className="text-sm">
            <legend className="mb-2 font-medium">Plan</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {FIRM_CHECKOUT_PLANS.map((p) => (
                <label
                  key={p.id}
                  className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2 ${
                    plan === p.id ? "border-gold bg-gold/10" : "border-border"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="firmPlan"
                      checked={plan === p.id}
                      onChange={() => setPlan(p.id)}
                    />
                    <span className="font-medium">{p.label}</span>
                  </span>
                  <span className="mt-1 pl-6 text-muted-foreground">{p.priceLabel}</span>
                  <span className="mt-1 pl-6 text-xs text-muted-foreground">{p.blurb}</span>
                </label>
              ))}
            </div>
          </fieldset>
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
            {busy
              ? "Opening Checkout…"
              : `Subscribe ${selected.priceLabel} with Stripe`}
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
