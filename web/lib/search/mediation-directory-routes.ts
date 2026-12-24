/**
 * Landing mediation Area options and destination URLs.
 * Family has a directory category. Other types use /search with practice + location,
 * plus official free scheme links (Acas, HMCTS, CMC).
 */

export const MEDIATION_DIRECTORY_AREAS = [
  { id: "family", label: "Family" },
  { id: "workplace", label: "Workplace / Employment" },
  { id: "civil", label: "Civil & Small claims" },
  { id: "community", label: "Community / Neighbour" },
] as const;

export type MediationDirectoryAreaId = (typeof MEDIATION_DIRECTORY_AREAS)[number]["id"];

export type MediationFreeScheme = {
  label: string;
  href: string;
  note: string;
};

export type MediationRoutePlan = {
  area: MediationDirectoryAreaId;
  href: string;
  query: string;
  practiceArea?: string;
  schemes: MediationFreeScheme[];
};

const AREA_IDS = new Set<string>(MEDIATION_DIRECTORY_AREAS.map((a) => a.id));

export function parseMediationDirectoryArea(
  value: string | undefined | null,
): MediationDirectoryAreaId {
  const id = (value ?? "").trim().toLowerCase();
  if (AREA_IDS.has(id)) return id as MediationDirectoryAreaId;
  return "family";
}

function withLocation(path: string, location: string | undefined, extra?: Record<string, string>): string {
  const qs = new URLSearchParams();
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) qs.set(k, v);
    }
  }
  const loc = location?.trim();
  if (loc) qs.set("location", loc);
  const str = qs.toString();
  return str ? `${path}?${str}` : path;
}

/** Destination for a landing mediation submit. Location is always forwarded when set. */
export function mediationDirectoryHref(
  areaValue: string | undefined | null,
  location: string | undefined | null,
): string {
  const area = parseMediationDirectoryArea(areaValue);
  const loc = location?.trim() || undefined;

  if (area === "family") {
    return withLocation("/category/family-mediation", loc);
  }

  if (area === "workplace") {
    return withLocation("/search", loc, {
      q: "workplace mediation",
      practiceArea: "employment",
      mediation: "workplace",
    });
  }

  if (area === "civil") {
    return withLocation("/search", loc, {
      q: "small claims mediation",
      practiceArea: "consumer_small_claims",
      mediation: "civil",
    });
  }

  return withLocation("/search", loc, {
    q: "neighbour mediation",
    practiceArea: "neighbour_dispute",
    mediation: "community",
  });
}

export function mediationFreeSchemes(areaValue: string | undefined | null): MediationFreeScheme[] {
  const area = parseMediationDirectoryArea(areaValue);
  if (area === "family") {
    return [
      {
        label: "Family Mediation Council: find a mediator",
        href: "https://www.familymediationcouncil.org.uk/find-local-mediator/",
        note: "Accredited family mediators. Legal aid may cover mediation if you qualify.",
      },
    ];
  }
  if (area === "workplace") {
    return [
      {
        label: "Acas early conciliation",
        href: "https://www.acas.org.uk/early-conciliation",
        note: "Free Acas step before most employment tribunal claims.",
      },
      {
        label: "Acas mediation",
        href: "https://www.acas.org.uk/mediation",
        note: "Workplace mediation through Acas.",
      },
    ];
  }
  if (area === "civil") {
    return [
      {
        label: "HMCTS Small Claims Mediation",
        href: "https://www.gov.uk/make-court-claim-for-money/mediation",
        note: "Free court mediation for many money claims of £10,000 or less.",
      },
      {
        label: "Civil Mediation Council: find a mediator",
        href: "https://civilmediation.org/find-a-mediator/",
        note: "Civil and commercial mediators regulated by the CMC.",
      },
    ];
  }
  return [
    {
      label: "GOV.UK: neighbour disputes and mediation",
      href: "https://www.gov.uk/how-to-resolve-neighbour-disputes/use-a-mediation-service",
      note: "Official guide to using a mediation service for neighbour disputes.",
    },
    {
      label: "Civil Mediation Council: community mediation map",
      href: "https://civilmediation.org/community-mediation-map/",
      note: "Local community mediation services, including neighbour disputes.",
    },
  ];
}
