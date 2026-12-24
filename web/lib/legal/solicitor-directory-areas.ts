/**
 * Citizen-facing solicitor "Area of law" options for directory search entry points.
 * Built from the legal-issue taxonomy; excludes fine-grained consumer_* micro-slugs.
 */
import { LEGAL_ISSUE_TAXONOMY } from "@/lib/legal/legal-issue-taxonomy-data";

export type SolicitorDirectoryArea = {
  slug: string;
  displayName: string;
};

export const SOLICITOR_DIRECTORY_AREAS: SolicitorDirectoryArea[] = (() => {
  const bySlug = new Map<string, string>();
  for (const entry of LEGAL_ISSUE_TAXONOMY) {
    const { slug, canonicalName } = entry;
    if (slug.startsWith("consumer_") && slug !== "consumer_small_claims") continue;
    if (!bySlug.has(slug)) bySlug.set(slug, canonicalName);
  }
  return [...bySlug.entries()]
    .map(([slug, displayName]) => ({ slug, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
})();
