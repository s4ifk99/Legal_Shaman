import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { listCarersDrafts, loadCarersDraftIndex } from "@/lib/carers/drafts";
import { canPreviewCarersHub } from "@/lib/carers/visibility";

export const metadata: Metadata = {
  title: "Carers hub (preview)",
  description:
    "Draft England and Wales signposting guides for unpaid carers, with free help first. Not legal advice.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<{ preview?: string }>;
};

const FREE_HELP = [
  {
    name: "Dorset Carer Service (Help & Care)",
    detail: "Dorset Council area. Tel 0303 303 0153. Email carers@helpandcare.org.uk.",
    url: "https://www.helpandcare.org.uk/dorset-carer-service/",
  },
  {
    name: "Carers UK",
    detail: "National helpline 0808 808 7777.",
    url: "https://www.carersuk.org/help-and-advice/",
  },
  {
    name: "Citizens Advice",
    detail: "Benefits, employment, housing and care charging signposting.",
    url: "https://www.citizensadvice.org.uk/",
  },
  {
    name: "Age UK",
    detail: "Older carers, Pension Credit and care fees.",
    url: "https://www.ageuk.org.uk/",
  },
  {
    name: "Local Government and Social Care Ombudsman",
    detail: "Complaints about adult social care after the council process.",
    url: "https://www.lgsco.org.uk/",
  },
];

export default async function CarersHubPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const allowed = await canPreviewCarersHub(params.preview);
  if (!allowed) notFound();

  const index = loadCarersDraftIndex();
  const drafts = listCarersDrafts();
  const previewQ = params.preview?.trim() || "1";
  const q = `?preview=${encodeURIComponent(previewQ)}`;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <p className="text-xs uppercase tracking-wide text-gold">Preview · unpaid carers</p>
        <header className="mt-3 space-y-3">
          <h1 className="font-serif text-3xl font-bold text-foreground md:text-4xl">Carers hub</h1>
          <p className="text-muted-foreground">
            Draft situation guides for unpaid carers in England and Wales. Signposting only, not
            legal advice. Rates cited for 2026/27 where published. Scotland and Northern Ireland
            often use different schemes; each guide notes material differences.
          </p>
          <p className="text-sm text-muted-foreground">
            Free multilingual carers Q&A (no account) is on the{" "}
            <Link
              href="/embed/signpost/carers?region=dorset"
              className="font-medium text-primary hover:underline"
            >
              carers embed
            </Link>
            .{" "}
            <Link href="/ask-the-shaman" className="font-medium text-primary hover:underline">
              Ask the Shaman
            </Link>{" "}
            also replies in your message language after you sign in. Service names and phone numbers
            stay unchanged.
          </p>
        </header>

        <section className="mt-10">
          <h2 className="font-serif text-xl font-semibold text-foreground">Draft guides</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Status: {index.status}. Stored under <code className="text-xs">data/carers-drafts/</code>{" "}
            so promote does not rewrite the live wiki index until approved.
          </p>
          <ul className="mt-4 space-y-3">
            {drafts.map((draft) => (
              <li key={draft.slug}>
                <Link
                  href={`/carers/${draft.slug}${q}`}
                  className="block rounded-lg border border-border/60 px-4 py-3 transition-colors hover:border-gold/40"
                >
                  <span className="text-xs uppercase tracking-wide text-gold">{draft.matter}</span>
                  <span className="mt-1 block font-medium text-foreground">{draft.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{draft.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="font-serif text-xl font-semibold text-foreground">Free help first</h2>
          <ul className="mt-4 space-y-3">
            {FREE_HELP.map((item) => (
              <li key={item.name} className="rounded-lg border border-border/60 px-4 py-3">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {item.name}
                </a>
                <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10 rounded-lg border border-gold/30 bg-card px-4 py-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">How these drafts get published</p>
          <p className="mt-2">
            Copy an Approved draft into a normal <code className="text-xs">blog-drafts/YYYY-MM-DD</code>{" "}
            batch, run match free, then <code className="text-xs">wiki:promote-local-approved</code>.
            Do not hand edit <code className="text-xs">wiki-published.json</code> from this hub.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
