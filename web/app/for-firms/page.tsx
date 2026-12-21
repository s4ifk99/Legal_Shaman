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
import { ArrowRight, EyeOff, Shield, Users } from "lucide-react";

export const metadata: Metadata = {
  title: "For firms",
  description:
    "Organic referral partner listing and Signpost embed for UK law firms and advice agencies. Legal Shaman directs matching visitors to your team. Not legal advice.",
  alternates: { canonical: "https://www.legalshaman.com/for-firms" },
};

const embedBenefits = [
  {
    icon: Users,
    title: "Help visitors you cannot take",
    body: "When a matter is outside your capacity or practice area, Signpost gives the person a clear next step on your site instead of a dead end.",
  },
  {
    icon: EyeOff,
    title: "Competitors stay off your embed",
    body: "The iframe on your site does not parade direct competitors in your own area. You keep the relationship while the visitor still gets routed help.",
  },
  {
    icon: Shield,
    title: "Signposting only",
    body: "We do not give legal advice, recommend a named solicitor as counsel, or assess a case. Matches come from stored register data.",
  },
];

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
          Payment received. Your organic referral partner listing activates once Stripe confirms the
          payment (usually within a minute). You will get a VAT invoice by email.
        </div>
      ) : null}
      {partnerReturn === "cancelled" ? (
        <div className="border-b border-border bg-muted/40 px-4 py-3 text-center text-sm text-muted-foreground">
          Checkout cancelled. No charge was made. You can try again below, or email{" "}
          <a href="mailto:questions@legalshaman.com" className="text-primary underline">
            questions@legalshaman.com
          </a>{" "}
          for an invoice.
        </div>
      ) : null}

      <section className="relative overflow-hidden border-b-2 border-gold/30 bg-gradient-to-b from-background to-muted/30 py-12 md:py-16">
        <SpiralBackground />
        <div className="relative mx-auto max-w-4xl px-4">
          <p className="text-sm font-medium text-gold">For firms and advice agencies</p>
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
                ? "We direct matching visitors to your team"
                : "Put Signpost on your site for visitors you cannot take"}
            </h1>
          </div>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            {showPartnerOffer
              ? "People come to Legal Shaman with a problem. Matching Help signposts free help and legal aid first, then can point suitable matters toward your practice. List as an organic referral partner, and paste the free Signpost widget on your own site for overflow."
              : "People come to Legal Shaman with a problem. Paste the free Signpost widget on your site so visitors you cannot take still get a next step: free help and legal aid first, then the register. An optional organic referral partner listing is in preparation."}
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
              See how Signpost works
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
            Paste Signpost on your firm or advice site. When someone lands with a matter you cannot
            take, we route them to free help and legal aid first, then suitable next steps from the
            register. You keep the relationship on your domain while Legal Shaman does the
            signposting.
          </p>

          <ul className="mt-6 max-w-2xl space-y-3 text-muted-foreground">
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
              <span>
                Useful for overflow, out of area enquiries, and matters outside your practice areas.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
              <span>
                The embed on your site does not show direct competitors in your own practice area.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
              <span>
                Signposting only: no legal advice and no named solicitor recommendation as counsel.
              </span>
            </li>
          </ul>

          <h3 className="mt-10 font-serif text-xl font-bold text-foreground">Paste this iframe</h3>
          <p className="mt-2 text-muted-foreground">
            Same snippet as{" "}
            <Link href="/embed/install" className="text-primary underline">
              /embed/install
            </Link>
            . Height can be changed to fit your page.
          </p>
          <div className="mt-6 rounded-2xl border border-gold/30 bg-card p-6">
            <SignpostInstallPanel />
          </div>

          <h3 className="mt-12 font-serif text-xl font-bold text-foreground">Preview</h3>
          <p className="mt-2 text-muted-foreground">What visitors see inside the widget.</p>
          <div className="mt-6">
            <SignpostWidget variant="page" />
          </div>
        </div>
      </section>

      <section className="relative border-t-2 border-gold/30 py-12 md:py-16">
        <div className="relative mx-auto max-w-4xl px-4">
          <h2 className="font-serif text-xl font-bold text-foreground md:text-2xl">
            How the embed works for your practice
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Supporting detail for the Signpost widget. The organic referral listing and the embed
            are the two offers above.
          </p>
          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {embedBenefits.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-gold/20 bg-card/80 p-5 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/15">
                  <item.icon className="h-5 w-5 text-gold" />
                </div>
                <h3 className="mt-3 font-serif text-base font-bold text-foreground">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            ))}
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
