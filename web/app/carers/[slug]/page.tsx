import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CarersGuideView } from "@/components/carers/carers-guide-view";
import { getCarersDraftBySlug, listCarersDrafts } from "@/lib/carers/drafts";
import { canPreviewCarersHub } from "@/lib/carers/visibility";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
};

export async function generateStaticParams() {
  return listCarersDrafts().map((draft) => ({ slug: draft.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = getCarersDraftBySlug(slug);
  return {
    title: page ? `${page.title} (draft)` : "Carers guide draft",
    description: page?.summary,
    robots: { index: false, follow: false },
  };
}

export default async function CarersGuidePage({ params, searchParams }: PageProps) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const allowed = await canPreviewCarersHub(sp.preview);
  if (!allowed) notFound();

  const page = getCarersDraftBySlug(slug);
  if (!page) notFound();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <CarersGuideView page={page} previewQuery={sp.preview?.trim() || "1"} />
      </main>
      <Footer />
    </div>
  );
}
