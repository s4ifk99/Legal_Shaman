import Link from "next/link";
import type { Metadata } from "next";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { LegalShamanLogo } from "@/components/legal-shaman-logo";
import { SpiralBackground } from "@/components/spiral-decoration";
import { SignpostInstallPanel } from "@/components/signpost/signpost-install-panel";
import { SignpostWidget } from "@/components/signpost/signpost-widget";
import { OrganicPartnerOffer } from "@/components/for-firms/organic-partner-offer";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
  organicPartnerOfferVisible,
  organicPartnerVisibleFor,
} from "@/lib/organic-partners/visibility";
import { ArrowRight } from "lucide-react";

export const metadata: Metadata = {
  title: "For firms",
  description:
    "Organic referrals for the legal industry, plus a free Signpost embed. Legal Shaman directs matching visitors to your team. Not legal advice.",
  alternates: { canonical: "https://www.legalshaman.com/for-firms" },
};

type PageProps = {
  searchParams: Promise<{ partner?: string; session_id?: string }>;
};

export default async function ForFirmsPage({ searchParams }: PageProps) {
  const user = await getCurrentUser().catch(() => null);
  const showPartnerOffer =
    organicPartnerOfferVisible() || organicPartnerVisibleFor(user?.email ?? null);
  const sp = await searchParams;
  const partnerReturn = sp.partner?.trim().toLowerCase() || "";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      {partnerReturn === "success" ? (
        <div className="border-b border-gold/40 bg-gold/10 px-4 py-3 text-center text-sm text-foreground">
          Payment received. Your listing activates once Stripe confirms (usually within a minute).
          You will get a VAT invoice by email.
        </div>
      ) : null}
      {partnerReturn === "cancelled" ? (
        <div className="border-b border-border bg-muted/40 px-4 py-3 text-center text-sm text-muted-foreground">
          Checkout cancelled. No charge was made. Try again below, or email{" "}
          <a href="mailto:questions@legalshaman.com" className="text-primary underline">
            questions@legalshaman.com
          </a>{" "}
          for an invoice.
        </div>
      ) : null}

      <section className="relative overflow-hidden border-b-2 border-gold/30 bg-gradient-to-b from-background to-muted/30 py-12 md:py-16">
        <SpiralBackground />
        <div className="relative mx-auto max-w-4xl px-4">
          <p className="text-sm font-medium text-gold">
            {showPartnerOffer
              ? "Organic referrals for the legal industry"
              : "For the legal industry"}
          </p>
          <div className="mt-4 flex items-center gap-4">
            <div className="relative hidden sm:block">
              <div className="absolute -inset-2 rounded-full bg-gold/20 blur-md" />
              <LegalShamanLogo
                variant="mark"
                className="relative h-14 w-14 rounded-full border-2 border-gold/50 bg-background p-1"
              />
            </div>
            <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">
              {showPartnerOffer
                ? "Organic referrals to your team"
                : "Signpost embed for your website"}
            </h1>
          </div>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            {showPartnerOffer
              ? "For law firms, solicitors, advice organisations and others in the legal sector. Legal Shaman directs matching visitors to your team. Free Signpost embed for your site is below."
              : "For law firms, solicitors, advice organisations and others in the legal sector. Paste Signpost on your site to help visitors you cannot take. An organic referral listing is in preparation."}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {showPartnerOffer ? (
              <a
                href="#organic-partner"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Organic referral listing
                <ArrowRight className="h-4 w-4" />
              </a>
            ) : null}
            <a
              href="#signpost-embed"
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium ${
                showPartnerOffer
                  ? "border border-gold/40 bg-card text-foreground hover:border-gold"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }`}
            >
              Signpost embed
              {!showPartnerOffer ? <ArrowRight className="h-4 w-4" /> : null}
            </a>
            <Link
              href="/signpost"
              className="inline-flex items-center gap-2 rounded-lg border border-gold/40 bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:border-gold"
            >
              How Signpost works
            </Link>
          </div>
        </div>
      </section>

      {showPartnerOffer ? (
        <div id="organic-partner">
          <OrganicPartnerOffer />
        </div>
      ) : null}

      <section
        id="signpost-embed"
        className="relative border-t-2 border-gold/30 bg-gradient-to-b from-muted/20 to-background py-12 md:py-16"
      >
        <SpiralBackground className="opacity-30" />
        <div className="relative mx-auto max-w-4xl px-4">
          <p className="text-sm font-medium text-gold">Free for your website</p>
          <h2 className="mt-2 font-serif text-2xl font-bold text-foreground md:text-3xl">
            Embeddable Signpost widget
          </h2>
          <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Paste Signpost on your site. When you cannot take a matter, visitors still get a next
            step. Free help and legal aid come first. Direct competitors in your area stay off your
            embed.
          </p>

          <h3 className="mt-10 font-serif text-xl font-bold text-foreground">Paste this iframe</h3>
          <p className="mt-2 text-muted-foreground">
            Same snippet as{" "}
            <Link href="/embed/install" className="text-primary underline">
              /embed/install
            </Link>
            . Change the height to fit your page.
          </p>
          <div className="mt-6 rounded-2xl border border-gold/30 bg-card p-6">
            <SignpostInstallPanel />
          </div>

          <h3 className="mt-12 font-serif text-xl font-bold text-foreground">Preview</h3>
          <p className="mt-2 text-muted-foreground">What visitors see inside the widget.</p>
          <div className="mt-6">
            <SignpostWidget variant="page" />
          </div>

          <p className="mt-10 text-sm text-muted-foreground">
            Questions:{" "}
            <a href="mailto:questions@legalshaman.com" className="text-primary underline">
              questions@legalshaman.com
            </a>{" "}
            or{" "}
            <a
              href="https://www.linkedin.com/in/aleemthedreamm/"
              className="text-primary underline"
            >
              LinkedIn
            </a>
            . Legal Shaman is not a law firm and does not provide legal advice.
          </p>
        </div>
      </section>

      <Footer />
    </div>
  );
}
