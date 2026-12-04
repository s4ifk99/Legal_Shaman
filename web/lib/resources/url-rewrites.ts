/**
 * Canonical replacements for dead or moved resource URLs.
 *
 * Apply when writing or rendering a resource link. Trailing slashes are
 * ignored when matching. Host-only aliases (www / apex, http / https) are
 * tried as well.
 *
 * Path mismatches from the Dec 2026 audit that already point at a live,
 * appropriate page (for example Money Helper or National Debtline
 * homepages versus a retired campaign URL) are left unchanged.
 */
export type UrlRewrite = {
  from: string;
  to: string;
  /** Optional note for the link checker / PR report. */
  reason?: string;
};

export const RESOURCE_URL_REWRITES: UrlRewrite[] = [
  // Family Mediation Council
  {
    from: "https://www.familymediationcouncil.org.uk/find-a-mediator/",
    to: "https://www.familymediationcouncil.org.uk/find-local-mediator/",
    reason: "FMC find-a-mediator path is 404",
  },

  // Citizens Advice
  {
    from: "https://www.citizensadvice.org.uk/about-us/contact-us/contact-us/advice-line/",
    to: "https://www.citizensadvice.org.uk/about-us/contact-us/",
    reason: "Adviceline page moved to Contact us",
  },
  {
    from: "https://www.citizensadvice.org.uk/about-us/our-work/advice-partnerships/advicelink-cymru/",
    to: "https://advicelinkcymru.org.uk/",
    reason: "AdviceLink Cymru partnership page is 404",
  },
  {
    from: "https://citizensadvice.org.uk/about-us/our-work/advice-partnerships/advicelink-cymru",
    to: "https://advicelinkcymru.org.uk/",
    reason: "AdviceLink Cymru partnership page is 404",
  },
  {
    from: "https://www.citizensadvice.org.uk/get-advice/",
    to: "https://www.citizensadvice.org.uk/about-us/contact-us/",
    reason: "/get-advice/ is 404",
  },

  // Housing Loss Prevention Advice Service
  {
    from: "https://www.gov.uk/guidance/housing-loss-prevention-advice-service",
    to: "https://www.gov.uk/get-housing-loss-advice",
    reason: "HLPAS vanity URL is now /get-housing-loss-advice",
  },
  {
    from: "https://www.gov.uk/legal-aid/homelessness",
    to: "https://www.gov.uk/get-housing-loss-advice",
    reason: "Old homelessness legal-aid path now redirects to generic /legal-aid; HLPAS is the intended door",
  },

  // LawWorks
  {
    from: "https://www.lawworks.org.uk/our-services/",
    to: "https://www.lawworks.org.uk/find-legal-advice/individuals/find-legal-advice-clinic",
    reason: "/our-services/ is 404",
  },
  {
    from: "https://www.lawworks.org.uk/legal-advice-individuals/find-legal-advice-clinic-near-you",
    to: "https://www.lawworks.org.uk/find-legal-advice/individuals/find-legal-advice-clinic",
    reason: "Clinic finder canonical path",
  },
  {
    from: "https://www.lawworks.org.uk/solicitors-and-volunteers/resources/guide-pro-bono-other-free-advice-england-wales",
    to: "https://probonocommittee.uk/guide",
    reason: "LawWorks copy of the pro bono guide is 404; official hub is the Pro Bono Committee",
  },

  // Shelter
  {
    from: "https://www.shelter.org.uk/get_help",
    to: "https://england.shelter.org.uk/get_help",
    reason: "www.shelter.org.uk/get_help is 404; England help lives on england.shelter.org.uk",
  },

  // Advocate (Bar pro bono)
  {
    from: "https://www.weareadvocate.org.uk/get-legal-help",
    to: "https://weareadvocate.org.uk/apply-for-help/how-our-service-works.html",
    reason: "/get-legal-help is 404",
  },
  {
    from: "https://weareadvocate.org.uk/get-legal-help",
    to: "https://weareadvocate.org.uk/apply-for-help/how-our-service-works.html",
    reason: "/get-legal-help is 404",
  },

  // Successor domains
  {
    from: "https://www.hackneylawcentre.org.uk",
    to: "https://hclc.org.uk/",
    reason: "hackneylawcentre.org.uk DNS is gone; official site is hclc.org.uk",
  },
  {
    from: "https://hackneylawcentre.org.uk",
    to: "https://hclc.org.uk/",
    reason: "hackneylawcentre.org.uk DNS is gone; official site is hclc.org.uk",
  },
  {
    from: "https://www.bloomsburylegalclinic.org.uk/",
    to: "https://www.bil.ac.uk/about-us/community/law-clinic",
    reason: "bloomsburylegalclinic.org.uk DNS is gone; clinic is at Bloomsbury Institute",
  },
  {
    from: "https://rachelsvoice.co.uk/",
    to: "https://www.rachelsvoice.org.uk/",
    reason: "rachelsvoice.co.uk is down; project moved to .org.uk",
  },
  {
    from: "https://www.rachelsvoice.co.uk/",
    to: "https://www.rachelsvoice.org.uk/",
    reason: "rachelsvoice.co.uk is down; project moved to .org.uk",
  },

  // Advicenow directory pages
  {
    from: "https://www.advicenow.org.uk/help-directory",
    to: "https://www.advicenow.org.uk/get-help/legal-advice-and-helplines",
    reason: "Advicenow help-directory restructured",
  },
  {
    from: "https://www.advicenow.org.uk/signposting",
    to: "https://www.advicenow.org.uk/get-help/legal-advice-and-helplines",
    reason: "Advicenow /signposting is 404",
  },

  // Advicenow /guides/ → /get-help/ (verified against the Dec 2026 sitemap)
  {
    from: "https://www.advicenow.org.uk/guides/dealing-section-21-eviction-notice",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/eviction/how-deal-section-21-eviction-notice",
  },
  {
    from: "https://www.advicenow.org.uk/guides/fixing-problems-privately-rented-home",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/repairs/how-get-repairs-fixed-your-privately-rented-home",
  },
  {
    from: "https://www.advicenow.org.uk/guides/going-court-when-other-side-has-lawyer-and-you-dont",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court/going-court-when-other-side-has-lawyer-and-you-dont",
  },
  {
    from: "https://www.advicenow.org.uk/guides/going-court-or-tribunal-without-lawyer",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court",
  },
  {
    from: "https://www.advicenow.org.uk/guides/guide-family-law-legal-aid",
    to: "https://www.advicenow.org.uk/get-help/family-and-children/family-court/how-get-legal-aid-family-issue",
  },
  {
    from: "https://www.advicenow.org.uk/guides/guide-going-civil-court",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/overview-process-taking-someone-civil-court",
  },
  {
    from: "https://www.advicenow.org.uk/guides/guide-rent-guarantors",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/renting-and-tenancies/guarantors-who-they-are-and-what-they-do",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-access-free-legal-help",
    to: "https://www.advicenow.org.uk/get-help/legal-advice-and-helplines",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-make-small-claim-about-injuries-caused-car-accident",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/make-small-claim-about-injuries-caused-car",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-prepare-trial-bundle-and-index",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/how-prepare-trial-bundle-and-index",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-prepare-pdf-bundles-court-hearings",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/how-prepare-trial-bundle-and-index",
    reason: "PDF-bundle guide withdrawn; trial-bundle guide is the current equivalent",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-settle-civil-claim",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/how-settle-civil-claim",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-sort-out-your-legal-problem-or-instead-going-court",
    to: "https://www.advicenow.org.uk/get-help/going-court/ways-resolve-dispute/sort-out-your-legal-problem-or-instead-going-court",
  },
  {
    from: "https://www.advicenow.org.uk/guides/how-write-skeleton-argument",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court",
    reason: "Skeleton-argument guide no longer in the sitemap",
  },
  {
    from: "https://www.advicenow.org.uk/guides/sending-documents-court-and-other-side",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court",
    reason: "Sending-documents guide no longer in the sitemap",
  },
  {
    from: "https://www.advicenow.org.uk/guides/representing-yourself-employment-tribunal",
    to: "https://www.advicenow.org.uk/get-help/employment/employment-tribunals/representing-yourself-employment-tribunal",
  },
  {
    from: "https://www.advicenow.org.uk/guides/preparing-employment-tribunal-case",
    to: "https://www.advicenow.org.uk/get-help/employment/employment-tribunals",
  },
  {
    from: "https://www.advicenow.org.uk/guides/preliminary-hearings-employment-tribunal",
    to: "https://www.advicenow.org.uk/get-help/employment/employment-tribunals",
  },
  {
    from: "https://www.advicenow.org.uk/guides/right-rent",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/renting-and-tenancies/right-rent-checks",
  },
  {
    from: "https://www.advicenow.org.uk/guides/showing-you-are-good-tenant",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/renting-and-tenancies/how-show-landlord-you-will-be-good-tenant",
  },
  {
    from: "https://www.advicenow.org.uk/guides/step-step-guide-raising-grievance-work",
    to: "https://www.advicenow.org.uk/get-help/employment/sorting-out-problem-work/grievance-letter-tool",
  },
  {
    from: "https://www.advicenow.org.uk/guides/time-limits-suing-someone",
    to: "https://www.advicenow.org.uk/get-help/going-court/small-claims-and-civil-court/time-limits-suing-someone",
  },
  {
    from: "https://www.advicenow.org.uk/guides/what-do-if-threatened-homelessness",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/homelessness/what-do-if-you-are-threatened-homelessness",
  },
  {
    from: "https://www.advicenow.org.uk/guides/what-do-if-you-are-homeless",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/homelessness/what-do-if-you-are-homeless",
  },
  {
    from: "https://www.advicenow.org.uk/guides/challenge-your-homelessness-application",
    to: "https://www.advicenow.org.uk/get-help/housing-and-homelessness/homelessness",
    reason: "Challenge-your-application guide withdrawn; homelessness hub is the current landing page",
  },
  {
    from: "https://www.advicenow.org.uk/guides/dealing-discrimination-and-other-problems-work",
    to: "https://www.advicenow.org.uk/get-help/civil-rights/discrimination",
  },
  {
    from: "https://www.advicenow.org.uk/guides/gathering-evidence-about-discrimination-work",
    to: "https://www.advicenow.org.uk/discrimination-work",
  },
  {
    from: "https://www.advicenow.org.uk/guides/everything-you-need-know-about-remote-hearings",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court/court-and-tribunal-hearings-video-or-phone-call",
  },
  {
    from: "https://www.advicenow.org.uk/guides/who-can-accompany-you-disciplinary-hearing",
    to: "https://www.advicenow.org.uk/get-help/employment/sorting-out-problem-work/disciplinary-procedures",
  },

  // Other confirmed 404s in our own resource data
  {
    from: "https://www.ageuk.org.uk/information-advice/money-legal/legal-issues/free-legal-advice/",
    to: "https://www.ageuk.org.uk/information-advice/money-legal/legal-issues/legal-advice/",
    reason: "Age UK free-legal-advice page is 404",
  },
  {
    from: "https://www.barcouncil.org.uk/resource/guide-to-representing-yourself-in-court.html",
    to: "https://www.advicenow.org.uk/get-help/going-court/representing-myself-court",
    reason: "Bar Council self-representation guide URL is 404; Advicenow has the current equivalent",
  },
  {
    from: "https://www.bpp.com/about-bpp/pro-bono",
    to: "https://www.bpp.com/about-bpp",
    reason: "BPP pro bono centre path is 404; organisation page is live",
  },
  {
    from: "https://www.libertyhumanrights.org.uk/advice_information/lgbtq-people-of-colour-rights/",
    to: "https://www.libertyhumanrights.org.uk/advice-and-information/",
    reason: "Liberty LGBTQ advice page is 404",
  },
  {
    from: "https://www.ricsfirms.com/home/party-wall/",
    to: "https://www.ricsfirms.com/",
    reason: "RICS party-wall finder path is 404",
  },
  {
    from: "https://www.gov.uk/guidance/how-to-join-a-court-or-tribunal-hearing-by-video",
    to: "https://www.gov.uk/government/publications/how-to-join-a-cloud-video-platform-cvp-hearing",
    reason: "GOV.UK video-hearing guidance path is 404",
  },
  {
    from: "https://www.acas.org.uk/grievance",
    to: "https://www.acas.org.uk/grievance-procedure-step-by-step",
    reason: "ACAS /grievance is 404",
  },
  {
    from: "https://www.acas.org.uk/paternity-leave",
    to: "https://www.acas.org.uk/paternity",
    reason: "ACAS /paternity-leave is 404; /paternity is the current short URL",
  },
  {
    from: "https://www.sortingoutseparation.org.uk/",
    to: "https://www.gov.uk/separation-divorce",
    reason: "sortingoutseparation.org.uk times out; GOV.UK separation/divorce guidance is live",
  },
  {
    from: "https://www.citizensadvice.org.uk/consumer/parking-travel-leisure/parking-tickets/",
    to: "https://www.citizensadvice.org.uk/law-and-courts/parking-tickets/",
    reason: "CA parking-ticket advice moved under law-and-courts",
  },
  {
    from: "https://www.citizensadvice.org.uk/consumer/parking-tickets/",
    to: "https://www.citizensadvice.org.uk/law-and-courts/parking-tickets/",
  },
  {
    from: "https://www.citizensadvice.org.uk/consumer/cars/parking-tickets/",
    to: "https://www.citizensadvice.org.uk/law-and-courts/parking-tickets/",
  },
  {
    from: "https://www.citizensadvice.org.uk/family/death-and-wills/making-a-will/",
    to: "https://www.citizensadvice.org.uk/family/death-and-wills/",
    reason: "CA making-a-will path is 404; the death-and-wills section is live",
  },
  {
    from: "https://www.citizensadvice.org.uk/law-and-courts/human-rights/",
    to: "https://www.citizensadvice.org.uk/law-and-courts/",
    reason: "CA human-rights path is 404",
  },
  {
    from: "https://www.citizensadvice.org.uk/law-and-courts/legal-system/taking-legal-action/letter-templates/",
    to: "https://www.citizensadvice.org.uk/law-and-courts/legal-system/",
    reason: "CA letter-templates path is 404",
  },
  {
    from: "https://www.gov.uk/apply-for-help-with-court-transcript-costs",
    to: "https://www.gov.uk/apply-transcript-court-tribunal-hearing",
    reason: "GOV.UK transcript-cost path is 404; apply-transcript is the current guide",
  },
];

/** Organisations whose websites have disappeared and have no safe successor URL. */
export const REMOVED_RESOURCE_HOSTS = [
  "migrantlegalsupport.org",
] as const;

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function hostAliases(url: string): string[] {
  const aliases = new Set<string>([url, stripSlash(url)]);
  try {
    const u = new URL(url);
    const hosts = new Set<string>([u.host]);
    if (u.host.startsWith("www.")) hosts.add(u.host.slice(4));
    else hosts.add(`www.${u.host}`);
    const protocols = u.protocol === "http:" ? ["http:", "https:"] : [u.protocol, "http:"];
    for (const host of hosts) {
      for (const protocol of protocols) {
        const next = `${protocol}//${host}${u.pathname}${u.search}${u.hash}`;
        aliases.add(next);
        aliases.add(stripSlash(next));
      }
    }
  } catch {
    // leave the raw string only
  }
  return [...aliases];
}

const REWRITE_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const { from, to } of RESOURCE_URL_REWRITES) {
    for (const alias of hostAliases(from)) {
      if (!map.has(alias)) map.set(alias, to);
    }
  }
  return map;
})();

export function canonicalizeResourceUrl(url: string): string {
  return stripSlash(url.trim());
}

/**
 * Return the current URL for a stored resource link, or the original string
 * if it is not in the rewrite table.
 */
export function rewriteResourceUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  const direct = REWRITE_MAP.get(trimmed) ?? REWRITE_MAP.get(stripSlash(trimmed));
  if (direct) return direct;
  try {
    const u = new URL(trimmed);
    for (const alias of hostAliases(u.toString())) {
      const hit = REWRITE_MAP.get(alias);
      if (hit) return hit;
    }
  } catch {
    // not an absolute URL
  }
  return trimmed;
}

export function isRemovedResourceUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return (REMOVED_RESOURCE_HOSTS as readonly string[]).includes(host);
  } catch {
    return (REMOVED_RESOURCE_HOSTS as readonly string[]).some((host) =>
      url.toLowerCase().includes(host),
    );
  }
}

/** Rewrite every absolute http(s) URL inside a block of text (wiki bodies, etc.). */
export function rewriteResourceUrlsInText(text: string): string {
  return text.replace(/https?:\/\/[^\s)\]"'<>]+/gi, (match) => {
    const trailing = match.match(/[.,;:]+$/)?.[0] ?? "";
    const core = trailing ? match.slice(0, -trailing.length) : match;
    if (isRemovedResourceUrl(core)) {
      return trailing;
    }
    return rewriteResourceUrl(core) + trailing;
  });
}
