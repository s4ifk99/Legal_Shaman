"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ORGANIC_PARTNER_PRACTICE_AREAS,
  isOrganicPartnerInvoiceRequestBlurb,
} from "@/lib/organic-partners/config";

type Partner = {
  id: string;
  firmName: string;
  contactName: string | null;
  contactEmail: string;
  blurb: string | null;
  status: string;
  effectiveStatus: string;
  practiceAreas: string[];
  locationsCovered: string[];
  startsAt: string | null;
  endsAt: string | null;
  referralClickCount: number;
  stripeInvoiceId: string | null;
  createdAt: string;
};

export default function AdminOrganicPartnersPage() {
  const [partners, setPartners] = useState<Partner[] | null>(null);
  const [billingConfigured, setBillingConfigured] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [firmName, setFirmName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [blurb, setBlurb] = useState("");
  const [locations, setLocations] = useState("");
  const [areas, setAreas] = useState<string[]>(["employment"]);
  const [collectionMethod, setCollectionMethod] = useState<"send_invoice" | "charge_automatically">(
    "send_invoice",
  );
  const [daysUntilDue, setDaysUntilDue] = useState(14);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/organic-partners", { credentials: "include" });
    if (!r.ok) {
      setErr("Not authorised or unavailable (" + r.status + ")");
      return;
    }
    const data = (await r.json()) as { partners: Partner[]; billingConfigured: boolean };
    setPartners(data.partners);
    setBillingConfigured(data.billingConfigured);
    setErr(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleArea(area: string) {
    setAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  }

  async function sendInvoice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await fetch("/api/admin/organic-partners", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firmName,
          contactName: contactName || null,
          contactEmail,
          website: website || null,
          phone: phone || null,
          blurb: blurb || null,
          practiceAreas: areas,
          locationsCovered: locations
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          collectionMethod,
          daysUntilDue,
        }),
      });
      const data = (await r.json().catch(() => ({}))) as {
        error?: string;
        invoiceId?: string;
        invoiceUrl?: string | null;
        partnerId?: string;
      };
      if (!r.ok) {
        setErr(data.error || "invoice_failed");
        return;
      }
      setMsg(
        `Invoice ${data.invoiceId} created` +
          (data.invoiceUrl ? ` — ${data.invoiceUrl}` : "") +
          ` (partner ${data.partnerId})`,
      );
      setFirmName("");
      setContactEmail("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="font-serif text-2xl font-bold">Organic referral partners</h1>
      <p className="text-sm text-muted-foreground">
        Create a Stripe invoice (£299 + VAT) for a partner. Payment (Checkout or invoice) activates a
        12-month listing. Stripe invoice reminders apply when collection is send invoice.
      </p>
      {!billingConfigured ? (
        <p className="text-sm text-amber-800">
          Billing not configured. Set STRIPE_SECRET_KEY and STRIPE_ORGANIC_PARTNER_PRICE_ID (test
          mode).
        </p>
      ) : null}
      {err ? <p className="text-sm text-red-700">{err}</p> : null}
      {msg ? <p className="text-sm text-green-800">{msg}</p> : null}

      <form onSubmit={(e) => void sendInvoice(e)} className="space-y-3 rounded-xl border border-border p-4">
        <h2 className="font-medium">Send invoice</h2>
        <label className="block text-sm">
          Firm name
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={firmName}
            onChange={(e) => setFirmName(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Contact name
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Contact email
          <input
            type="email"
            className="mt-1 w-full rounded border px-2 py-1"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Website
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://"
          />
        </label>
        <label className="block text-sm">
          Phone
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Blurb
          <textarea
            className="mt-1 w-full rounded border px-2 py-1"
            rows={2}
            value={blurb}
            onChange={(e) => setBlurb(e.target.value)}
          />
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1">Practice areas</legend>
          <div className="flex flex-wrap gap-2">
            {ORGANIC_PARTNER_PRACTICE_AREAS.map((a) => (
              <label key={a} className="inline-flex items-center gap-1 rounded border px-2 py-0.5">
                <input
                  type="checkbox"
                  checked={areas.includes(a)}
                  onChange={() => toggleArea(a)}
                />
                {a}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm">
          Locations (comma separated)
          <input
            className="mt-1 w-full rounded border px-2 py-1"
            value={locations}
            onChange={(e) => setLocations(e.target.value)}
            placeholder="Leeds, West Yorkshire, england"
          />
        </label>
        <label className="block text-sm">
          Collection
          <select
            className="mt-1 w-full rounded border px-2 py-1"
            value={collectionMethod}
            onChange={(e) =>
              setCollectionMethod(e.target.value as "send_invoice" | "charge_automatically")
            }
          >
            <option value="send_invoice">Send invoice (card or bank via Stripe hosted page)</option>
            <option value="charge_automatically">Charge automatically (card on file)</option>
          </select>
        </label>
        {collectionMethod === "send_invoice" ? (
          <label className="block text-sm">
            Days until due
            <input
              type="number"
              min={1}
              max={90}
              className="mt-1 w-full rounded border px-2 py-1"
              value={daysUntilDue}
              onChange={(e) => setDaysUntilDue(Number(e.target.value) || 14)}
            />
          </label>
        ) : null}
        <button
          type="submit"
          disabled={busy || !billingConfigured}
          className="rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Sending…" : "Create and send invoice"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-medium">Partners</h2>
        {partners && partners.length === 0 ? (
          <p className="text-sm">No partners yet.</p>
        ) : null}
        {partners?.map((p) => (
          <article key={p.id} className="rounded-xl border border-border p-3 text-sm">
            <p className="font-medium">
              {p.firmName}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({p.effectiveStatus})
                {isOrganicPartnerInvoiceRequestBlurb(p.blurb) && !p.stripeInvoiceId
                  ? " · invoice request"
                  : ""}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {p.contactEmail}
              {p.contactName ? ` · ${p.contactName}` : ""} · clicks {p.referralClickCount}
              {p.endsAt ? ` · ends ${new Date(p.endsAt).toLocaleDateString("en-GB")}` : ""}
            </p>
            <p className="text-xs">
              Areas: {p.practiceAreas.join(", ") || "—"} · Locations:{" "}
              {p.locationsCovered.join(", ") || "—"}
            </p>
            {p.stripeInvoiceId ? (
              <p className="text-xs text-muted-foreground">Invoice {p.stripeInvoiceId}</p>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
