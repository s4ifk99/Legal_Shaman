import slugRedirects from "@/data/wiki-slug-redirects.json";

const MAP: Record<string, string> = slugRedirects;

/** Old wiki id (including literal u2019 or broken slash/backslash forms) to the new id. */
export function resolveWikiSlugRedirect(id: string): string | null {
  const normalized = id.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!normalized) return null;
  const direct = MAP[normalized];
  if (direct && direct !== normalized) return direct;
  return null;
}

export function wikiSlugRedirectEntries(): Array<{ from: string; to: string }> {
  return Object.entries(MAP).map(([from, to]) => ({ from, to }));
}
