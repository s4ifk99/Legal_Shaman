"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FIRM_CHECKOUT_PLANS,
  FIRM_PLAN_META,
  type FirmPlanId,
} from "@/lib/organic-partners/config";

type CheckoutPlan = FirmPlanId | null;

export function OrganicPartnerOffer() {
  const [checkoutPlan, setCheckoutPlan] = useState<CheckoutPlan>(null);
  const [firmName, setFirmName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedMeta = checkoutPlan ? FIRM_PLAN_META[checkoutPlan] : null;

  function openCheckout(plan: FirmPlanId) {
    setCheckoutPlan(plan);
    setError(null);
  }

  function closeCheckout(open: boolean) {
    if (busy) return;
    if (!open) {
      setCheckoutPlan(null);
      setError(null);
    }
  }

  async function startCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutPlan) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/organic-partners/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firmName,
          contactEmail,
          plan: checkoutPlan,
          // Practice areas / locations can be filled in after payment with the firm.
          practiceAreas: ["other"],
          locationsCovered: [],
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
            : data.error === "firm_name_required"
              ? "Enter your firm or organisation name."
              : data.error === "contact_email_required"
                ? "Enter a valid contact email."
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
    <section className="relative py-6 md:py-8" id="organic-partner">
      <div className="relative mx-auto max-w-5xl px-4">
        <h2 className="font-serif text-xl font-bold text-foreground md:text-2xl">
          Partner plans
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Choose a plan and check out with Stripe. Listings are labelled as organic referral
          partners. Free help and legal aid still come first.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 md:items-stretch">
          {FIRM_CHECKOUT_PLANS.map((p) => (
            <article
              key={p.id}
              className="flex h-full flex-col rounded-2xl border-2 border-gold/40 bg-card p-6 shadow-sm"
            >
              <h3 className="font-serif text-xl font-bold text-foreground">{p.label}</h3>
              <p className="mt-2 text-2xl font-semibold text-foreground">{p.priceLabel}</p>
              <p className="mt-4 flex-1 text-sm leading-relaxed text-muted-foreground">{p.blurb}</p>
              <button
                type="button"
                onClick={() => openCheckout(p.id)}
                className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Check out with Stripe
              </button>
            </article>
          ))}
        </div>

        <p className="mt-4 text-xs text-muted-foreground">
          Prefer an invoice (card or bank transfer)? Email{" "}
          <a href="mailto:questions@legalshaman.com" className="text-primary underline">
            questions@legalshaman.com
          </a>
          .
        </p>
      </div>

      <Dialog open={checkoutPlan != null} onOpenChange={closeCheckout}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Continue to Checkout</DialogTitle>
            <DialogDescription>
              {selectedMeta
                ? `${selectedMeta.label}: ${selectedMeta.priceLabel}. Enter firm details, then Stripe Hosted Checkout opens.`
                : "Enter firm details to continue."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void startCheckout(e)} className="space-y-4">
            <label className="block text-sm">
              Firm or organisation name
              <input
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
                value={firmName}
                onChange={(e) => setFirmName(e.target.value)}
                required
                autoComplete="organization"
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
                autoComplete="email"
              />
            </label>
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => closeCheckout(false)}
                className="inline-flex items-center justify-center rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {busy
                  ? "Opening Checkout…"
                  : selectedMeta
                    ? `Pay ${selectedMeta.priceLabel}`
                    : "Continue to Stripe"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
