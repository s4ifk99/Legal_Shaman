import { notFound } from "next/navigation";
import Link from "next/link";
import { MessagesClient } from "@/app/messages/messages-client";
import { PREVIEW_DETAILS, PREVIEW_THREADS } from "@/lib/messages/preview-fixtures";
import { SimpleHeader } from "@/components/v3/simple-header";
import { SimpleFooter } from "@/components/v3/simple-footer";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ mode?: string }>;
};

/** Local-only UI fixtures for inbox screenshots. Not available in production. */
export default async function DevMessagesPreviewPage({ searchParams }: PageProps) {
  if (process.env.NODE_ENV === "production") notFound();

  const raw = (await searchParams).mode?.trim() || "populated";
  const mode = raw === "empty" || raw === "auth" ? raw : "populated";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SimpleHeader />
      <div className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-950">
        Dev preview only · mode={mode} ·{" "}
        <Link href="/dev/messages-preview?mode=populated" className="underline">
          populated
        </Link>{" "}
        ·{" "}
        <Link href="/dev/messages-preview?mode=empty" className="underline">
          empty
        </Link>{" "}
        ·{" "}
        <Link href="/dev/messages-preview?mode=auth" className="underline">
          auth
        </Link>
      </div>
      <div className="flex flex-1 flex-col">
        <MessagesClient
          preview={{
            mode,
            threads: PREVIEW_THREADS,
            details: PREVIEW_DETAILS,
          }}
        />
      </div>
      <SimpleFooter />
    </div>
  );
}
