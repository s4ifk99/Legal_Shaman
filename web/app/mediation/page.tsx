import { redirect } from "next/navigation";
import { mediationDirectoryHref } from "@/lib/search/mediation-directory-routes";

type PageProps = {
  searchParams?: Promise<{ area?: string; location?: string }>;
};

/**
 * Landing mediation card posts here so each Area routes to the matching
 * directory or search page, with location forwarded.
 */
export default async function MediationEntryPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  redirect(mediationDirectoryHref(sp.area, sp.location));
}
