import { wikiPagePublicPath } from "@/lib/wiki/public-url";

export type CarersEmbedFooterLink = {
  href: string;
  label: string;
};

/**
 * Live wiki guides verified HTTP 200 on www.legalshaman.com (29 December 2026).
 * Used in the public carers embed while draft hub guides stay unpublished.
 */
export const CARERS_LIVE_WIKI_GUIDES = [
  {
    id: "Areas/Money, Benefits and Debt/Benefits and Universal Credit/Carers benefits",
    label: "Carers benefits guide",
  },
  {
    id: "Areas/Money, Benefits and Debt/Tax and Bills/Carers help and support",
    label: "Carers help and support",
  },
  {
    id: "Areas/Work and Employment/Your Rights at Work/Carers Leave Act 2023 Can I Take Time Off Work as a Carer",
    label: "Carer's leave guide",
  },
  {
    id: "Areas/Wills and Planning Ahead/Powers of Attorney/How to apply and get a Lasting Power of Attorney",
    label: "Lasting power of attorney",
  },
] as const;

const SITE = "https://www.legalshaman.com";

/**
 * Footer links for the public carers embed.
 * Never expose /carers draft hub or ?preview= while CARERS_HUB_PUBLIC is false.
 */
export function carersEmbedFooterLinks(opts: {
  hubPublic: boolean;
  siteOrigin?: string;
}): CarersEmbedFooterLink[] {
  const origin = (opts.siteOrigin || SITE).replace(/\/$/, "");
  const links: CarersEmbedFooterLink[] = [];

  if (opts.hubPublic) {
    links.push({ href: `${origin}/carers`, label: "Carers hub" });
  } else {
    for (const guide of CARERS_LIVE_WIKI_GUIDES) {
      links.push({
        href: `${origin}${wikiPagePublicPath(guide.id)}`,
        label: guide.label,
      });
    }
  }

  links.push({ href: origin + "/", label: "Powered by Legal Shaman" });
  return links;
}

/** True if a URL points at the unpublished carers draft hub (or any preview query). */
export function isCarersDraftOrPreviewHref(href: string): boolean {
  const lower = href.trim().toLowerCase();
  if (lower.includes("?preview=") || lower.includes("&preview=")) return true;
  try {
    const u = new URL(href, SITE);
    const path = u.pathname.replace(/\/+$/, "") || "/";
    if (path === "/carers" || path.startsWith("/carers/")) return true;
  } catch {
    if (/\/carers(\/|\?|$)/i.test(lower)) return true;
  }
  return false;
}

/** Serialise footer links the way the embed renders them (for HTML-shape tests). */
export function carersEmbedFooterHtml(opts: { hubPublic: boolean; siteOrigin?: string }): string {
  return carersEmbedFooterLinks(opts)
    .map((link) => `<a href="${link.href}">${link.label}</a>`)
    .join(" · ");
}
