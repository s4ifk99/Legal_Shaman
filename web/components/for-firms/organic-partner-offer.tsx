"use client";

import { useState } from "react";
import {
  ORGANIC_PARTNER_PRACTICE_AREAS,
  ORGANIC_PARTNER_PRICE_LABEL,
} from "@/lib/organic-partners/config";

type BusyAction = "checkout" | "invoice" | null;

export function OrganicPartnerOffer() {
  const [firmName, setFirmName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [locations, setLocations] = useState("");
  const [areas, setAreas] = useState<string[]>(["employment"]);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [invoiceRequested, setInvoiceRequested] = useState(false);

  function toggleArea(area: string) {
    setAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  }

  function payload() {
    return {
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
    };
  }

  async function startCheckout(e: React.FormEvent) {
    e.preventDefault();
    setBusy("checkout");
    setError(null);
    try {
      const r = await fetch("/api/organic-partners/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !data.url) {
        setError(
          data.error === "billing_not_configured"
            ? "Checkout is not configured yet. Try Request invoice, or email questions@legalshaman.com."
            : data.error || "Checkout failed",
        );
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Checkout failed");
    } finally {
      setBusy(null);
    }
  }

  async function requestInvoice(form: HTMLFormElement | null) {
    if (form && !form.reportValidity()) return;
    setBusy("invoice");
    setError(null);
    try {
      const r = await fetch("/api/organic-partners/request-invoice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || !data.ok) {
        setError(data.error || "Invoice request failed");
        return;
      }
      setInvoiceRequested(true);
    } catch {
      setError("Invoice request failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="relative py-12 md:py-16">
      <div className="relative mx-auto max-w-4xl px-4">
        <h2 className="font-serif text-2xl font-bold text-foreground md:text-3xl">
          Organic referral partner listing
        </h2>
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          A 12 month listing for the legal industry. When a visitor matches your practice areas and
          locations, Legal Shaman can direct them to your team. Labelled as an organic referral
          partner. Free help still comes first.
        </p>

        <p className="mt-6 text-lg font-medium text-foreground">{ORGANIC_PARTNER_PRICE_LABEL}</p>

        {invoiceRequested ? (
          <div className="mt-8 rounded-2xl border-2 border-gold/30 bg-card p-6">
            <p className="font-medium text-foreground">Invoice requested</p>
            <p className="mt-2 text-muted-foreground">
              Thanks. We will send a Stripe invoice for {ORGANIC_PARTNER_PRICE_LABEL} to{" "}
              <span className="text-foreground">{contactEmail}</span>. You can pay by card or bank
              transfer from that invoice.
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              Questions:{" "}
              <a href="mailto:questions@legalshaman.com" className="text-primary underline">
                questions@legalshaman.com
              </a>
              .
            </p>
          </div>
        ) : (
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
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex items-center rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {busy === "checkout" ? "Opening Checkout…" : "Checkout"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={(e) => void requestInvoice(e.currentTarget.form)}
                className="inline-flex items-center rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {busy === "invoice" ? "Sending request…" : "Request invoice"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
