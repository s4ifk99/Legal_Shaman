import type { DisputeKind } from "@/lib/cases/dispute-context";
import { isSolicitorComplaintStory } from "@/lib/cases/solicitor-complaint";
import { WILL_NOUN_RE } from "@/lib/cases/advisor-rules";
import {
  ALL_NATIONS,
  ENGLAND_WALES,
  GREAT_BRITAIN,
  filterByNation,
  orderForNation,
  type Nation,
  type NationCoverage,
} from "@/lib/cases/nation";
import {
  detectGuideNation,
  guideServicesFor,
  type UkGuideNation,
} from "@/lib/cases/pro-bono-guide-knowledge";
import {
  filterServicesForUnderstanding,
  understandMatter,
} from "@/lib/cases/understand-matter";

export type FreeServiceLead = {
  id: string;
  name: string;
  blurb: string;
  /** Optional public site — shown as named door, not a bare dump of links. */
  url?: string;
  phone?: string;
  /**
   * Nations this service can help (see lib/cases/nation.ts). Omitted = decided by
   * the legacy name/URL rules, else UK-wide.
   */
  nations?: NationCoverage;
};

/** Baseline doors when the matter is a problem with a solicitor (Exa-confirmed routes). */
export const SOLICITOR_COMPLAINT_SERVICES: FreeServiceLead[] = [
  {
    id: "legal-ombudsman",
    name: "Legal Ombudsman",
    blurb:
      "For poor service, delays, communication failures, lost papers, or bill disputes after you’ve complained to the firm (or waited 8 weeks). Can recommend apology, fee reduction, or compensation.",
    url: "https://www.legalombudsman.org.uk/how-to-complain/",
    phone: "0300 555 0333",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "sra-report",
    name: "Solicitors Regulation Authority (SRA)",
    blurb:
      "Report serious conduct concerns — dishonesty, misuse of money, discrimination, or rule breaches. Not for ordinary delays or fee arguments (use the Legal Ombudsman for those).",
    url: "https://www.sra.org.uk/consumers/problems/report-solicitor/",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "govuk-complain-legal-adviser",
    name: "GOV.UK — Complain about a legal adviser",
    blurb:
      "Official overview of the firm’s complaints process first, then Legal Ombudsman if unresolved.",
    url: "https://www.gov.uk/complain-about-legal-adviser",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "law-society-complain",
    name: "The Law Society — Complain about a solicitor",
    blurb:
      "Plain steps: complain to the firm, escalate service issues to the Legal Ombudsman, report conduct to the SRA.",
    url: "https://www.lawsociety.org.uk/public/for-public-visitors/using-a-solicitor/complain-about-a-solicitor",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "sra-right-to-complain",
    name: "SRA — Your right to complain",
    blurb:
      "Firms must publish a complaints procedure and tell you about the SRA and Legal Ombudsman.",
    url: "https://www.sra.org.uk/consumers/instructing/your-right-to-complain/",
 
    nations: ENGLAND_WALES,
  },
];

const DIVORCE: FreeServiceLead[] = [
  {
    id: "advicenow-divorce",
    name: "Advicenow — divorce & separation guides",
    blurb: "Plain-English guides on divorce, children, and money arrangements.",
    url: "https://www.advicenow.org.uk/",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "fmc-mediation",
    name: "Family Mediation Council — find a mediator",
    blurb: "Search for family mediators if you want to agree children or money without a contested hearing.",
    url: "https://www.familymediationcouncil.org.uk/find-local-mediator/",
    nations: ENGLAND_WALES,
  },
  {
    id: "sorting-out-separation",
    name: "Sorting Out Separation",
    blurb: "National online support and signposting for parents going through separation.",
    url: "https://www.gov.uk/separation-divorce",
    nations: ENGLAND_WALES,
  },
  {
    id: "law-centres-family",
    name: "Law Centres Network",
    blurb: "Find a local law centre that may help with family and related problems.",
    url: "https://www.lawcentres.org.uk/",
 
    nations: ENGLAND_WALES,
  },
];

const HOUSING: FreeServiceLead[] = [
  {
    id: "shelter",
    name: "Shelter England",
    blurb:
      "Free housing advice for tenants, including repairs and disrepair, deposit problems, and eviction risk.",
    url: "https://england.shelter.org.uk/get_help",
    phone: "0808 800 4444",
    nations: ["england"],
  },
  {
    id: "citizens-advice-housing",
    name: "Citizens Advice — housing",
    blurb:
      "Explains landlord repair duties, letter templates, and when to escalate. Does not chase the landlord for you.",
    url: "https://www.citizensadvice.org.uk/housing/",
    phone: "0800 144 8848",
    nations: ENGLAND_WALES,
  },
  {
    id: "justice-for-tenants",
    name: "Justice for Tenants",
    blurb:
      "Free advice and representation for tenants on disrepair and landlord repair failures. Does not replace an emergency homelessness call.",
    url: "https://www.justicefortenants.org/",
    phone: "020 3476 5548",
    nations: ENGLAND_WALES,
  },
  {
    id: "law-centres-housing",
    name: "Law Centres Network",
    blurb: "Local law centres often help with housing rights, notices, and serious disrepair.",
    url: "https://www.lawcentres.org.uk/",
    nations: ENGLAND_WALES,
  },
  // Housing Ombudsman is gated in filterServicesForUnderstanding: only when social landlord is known.
  {
    id: "housing-ombudsman",
    name: "Housing Ombudsman",
    blurb: "For many social landlords after you’ve completed their complaints process.",
    url: "https://www.housing-ombudsman.org.uk/",
    nations: ["england"],
  },
];

const EMPLOYMENT: FreeServiceLead[] = [
  {
    id: "acas",
    name: "ACAS",
    blurb: "Free guidance on workplace rights and Early Conciliation before most tribunal claims.",
    url: "https://www.acas.org.uk/",
    phone: "0300 123 1100",
 
    nations: GREAT_BRITAIN,
  },
  {
    id: "law-centres-work",
    name: "Law Centres Network",
    blurb: "Some law centres and clinics help with employment problems.",
    url: "https://www.lawcentres.org.uk/",
 
    nations: ENGLAND_WALES,
  },
];

const DEBT: FreeServiceLead[] = [
  {
    id: "national-debtline",
    name: "National Debtline",
    blurb: "Free debt advice across England, Wales and Scotland — budgets, creditors, and formal options explained.",
    url: "https://www.nationaldebtline.org/",
    phone: "0808 808 4000",
 
    nations: GREAT_BRITAIN,
  },
  {
    id: "stepchange",
    name: "StepChange",
    blurb: "Free debt charity — repayment plans and breathing space guidance.",
    url: "https://www.stepchange.org/",
 
    nations: ALL_NATIONS,
  },
];

const CONSUMER: FreeServiceLead[] = [
  {
    id: "resolver",
    name: "Resolver",
    blurb: "Free tool to complain to traders and keep a clear timeline.",
    url: "https://www.resolver.co.uk/",
 
    nations: ALL_NATIONS,
  },
  {
    id: "fos",
    name: "Financial Ombudsman Service",
    blurb: "For many bank, insurance, and finance complaints after the firm’s final response.",
    url: "https://www.financial-ombudsman.org.uk/",
 
    nations: ALL_NATIONS,
  },
];

const BENEFITS: FreeServiceLead[] = [
  {
    id: "citizens-advice-benefits",
    name: "Citizens Advice — benefits",
    blurb: "Free help with Universal Credit decisions, sanctions, and appeals.",
    url: "https://www.citizensadvice.org.uk/benefits/",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "gov-mr",
    name: "GOV.UK — Mandatory reconsideration",
    blurb: "Official steps to ask DWP to look at a benefit decision again.",
    url: "https://www.gov.uk/mandatory-reconsideration",
 
    nations: GREAT_BRITAIN,
  },
  {
    id: "gov-appeal-benefit",
    name: "GOV.UK — Appeal a benefit decision",
    blurb: "How to appeal to the tribunal after mandatory reconsideration.",
    url: "https://www.gov.uk/appeal-benefit-decision",
 
    nations: GREAT_BRITAIN,
  },
  {
    id: "advicenow-benefits",
    name: "Advicenow",
    blurb: "Plain-English guides on benefits challenges and tribunals.",
    url: "https://www.advicenow.org.uk/",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "law-centres-benefits",
    name: "Law Centres Network",
    blurb: "Some local law centres help with benefits appeals — check what your area covers.",
    url: "https://www.lawcentres.org.uk/",
 
    nations: ENGLAND_WALES,
  },
];

const NEIGHBOUR: FreeServiceLead[] = [
  {
    id: "council-asb",
    name: "Your local council",
    blurb: "Noise and antisocial behaviour teams can investigate before you pay for private letters.",
 
    nations: ALL_NATIONS,
  },
  {
    id: "law-centres-neighbour",
    name: "Law Centres Network",
    blurb: "Useful if the dispute overlaps with housing, harassment, or protection issues.",
    url: "https://www.lawcentres.org.uk/",
 
    nations: ENGLAND_WALES,
  },
];

const GENERAL: FreeServiceLead[] = [
  {
    id: "advicenow-general",
    name: "Advicenow",
    blurb: "Guides that explain common legal processes in plain English.",
    url: "https://www.advicenow.org.uk/",
 
    nations: ENGLAND_WALES,
  },
  {
    id: "law-centres-general",
    name: "Law Centres Network",
    blurb: "Find free or low-cost local legal help by area.",
    url: "https://www.lawcentres.org.uk/",
 
    nations: ENGLAND_WALES,
  },
];

function curatedForKind(kind: DisputeKind | null | undefined): FreeServiceLead[] {
  switch (kind) {
    case "divorce":
      return DIVORCE;
    case "housing":
      return HOUSING;
    case "employment":
      return EMPLOYMENT;
    case "debt":
      return DEBT;
    case "consumer":
      return CONSUMER;
    case "neighbour":
      return NEIGHBOUR;
    case "benefits":
      return BENEFITS;
    default:
      return GENERAL;
  }
}

type OverlayKey = DisputeKind | "solicitor_complaint";

/**
 * Nation-specific doors added on top of the England & Wales curated lists, so
 * Scottish, Welsh and Northern Ireland users get their own equivalents rather
 * than a hole where the England-only services were.
 */
const NATION_OVERLAY: Partial<Record<Nation, Partial<Record<OverlayKey | "all", FreeServiceLead[]>>>> = {
  wales: {
    housing: [
      {
        id: "ombudsman-wales",
        name: "Public Services Ombudsman for Wales",
        blurb: "Complaints about councils and social landlords in Wales once their own complaints process is finished.",
        url: "https://www.ombudsman.wales/",
        nations: ["wales"],
      },
    ],
  },
  scotland: {
    all: [
      {
        id: "scotland-slab",
        name: "Scottish Legal Aid Board",
        blurb: "Runs legal aid in Scotland and lists solicitors who do legal aid work.",
        url: "https://www.slab.org.uk/",
        nations: ["scotland"],
      },
      {
        id: "scotland-mygov-legal-aid",
        name: "mygov.scot — legal aid",
        blurb: "The Scottish Government's guide to who can get legal aid.",
        url: "https://www.mygov.scot/legal-aid",
        nations: ["scotland"],
      },
    ],
    housing: [
      {
        id: "spso",
        name: "Scottish Public Services Ombudsman",
        blurb: "Final stage for complaints about councils and social landlords in Scotland.",
        url: "https://www.spso.org.uk/",
        nations: ["scotland"],
      },
    ],
    consumer: [
      {
        id: "advice-direct-scotland",
        name: "Advice Direct Scotland",
        blurb: "Free consumer and money advice for people in Scotland.",
        url: "https://advicedirect.scot/",
        nations: ["scotland"],
      },
    ],
    divorce: [
      {
        id: "relationships-scotland",
        name: "Relationships Scotland",
        blurb: "Family mediation and relationship support across Scotland.",
        url: "https://www.relationships-scotland.org.uk/",
        nations: ["scotland"],
      },
      {
        id: "scottish-mediation",
        name: "Scottish Mediation",
        blurb: "Find a mediator in Scotland.",
        url: "https://www.scottishmediation.org.uk/",
        nations: ["scotland"],
      },
    ],
    solicitor_complaint: [
      {
        id: "slcc",
        name: "Scottish Legal Complaints Commission",
        blurb: "Handles service complaints about Scottish solicitors after you have complained to the firm.",
        url: "https://www.scottishlegalcomplaints.org.uk/",
        nations: ["scotland"],
      },
      {
        id: "lawscot-complaints",
        name: "Law Society of Scotland",
        blurb: "Regulates Scottish solicitors and takes conduct concerns.",
        url: "https://www.lawscot.org.uk/",
        nations: ["scotland"],
      },
    ],
  },
  northern_ireland: {
    all: [
      {
        id: "ni-law-centre",
        name: "Law Centre NI",
        blurb: "Free legal advice on benefits, employment, housing and more in Northern Ireland.",
        url: "https://www.lawcentreni.org/",
        nations: ["northern_ireland"],
      },
      {
        id: "ni-advice-ni",
        name: "Advice NI",
        blurb: "Independent advice network across Northern Ireland.",
        url: "https://www.adviceni.net/",
        nations: ["northern_ireland"],
      },
      {
        id: "ni-nidirect-legal-aid",
        name: "nidirect — legal aid",
        blurb: "Official guide to legal aid in Northern Ireland.",
        url: "https://www.nidirect.gov.uk/articles/legal-aid-information",
        nations: ["northern_ireland"],
      },
    ],
    housing: [
      {
        id: "ni-housing-rights",
        name: "Housing Rights",
        blurb: "Free housing advice in Northern Ireland.",
        url: "https://www.housingrights.org.uk/housing-advice",
        nations: ["northern_ireland"],
      },
    ],
    employment: [
      {
        id: "ni-lra",
        name: "Labour Relations Agency",
        blurb: "Free workplace advice and conciliation (Northern Ireland's equivalent of Acas).",
        url: "https://www.lra.org.uk/",
        nations: ["northern_ireland"],
      },
    ],
    solicitor_complaint: [
      {
        id: "ni-lawsoc",
        name: "Law Society of Northern Ireland",
        blurb: "Regulates solicitors in Northern Ireland and takes complaints.",
        url: "https://lawsoc-ni.org/",
        nations: ["northern_ireland"],
      },
    ],
  },
};

function overlayFor(nation: Nation, key: OverlayKey): FreeServiceLead[] {
  const table = NATION_OVERLAY[nation];
  if (!table) return [];
  return [...(table[key] || []), ...(table.all || [])];
}

/**
 * Free-advice doors for this matter — merges claim-type curated leads with
 * Pro Bono Week guide doors for the user's UK nation.
 *
 * Every lead declares which nations it covers (lib/cases/nation.ts). Doors that
 * don't cover the user's nation are removed, nation-specific ones come first
 * for Wales / Scotland / Northern Ireland, and Scottish / Welsh / NI
 * equivalents are added. `nationHint` wins over anything we infer from the story.
 */
/** Curated free doors for wills, probate, and estate disputes. */
export const WILLS_PROBATE_SERVICES: FreeServiceLead[] = [
  {
    id: "citizens-advice-wills-probate",
    name: "Citizens Advice — Wills and probate",
    blurb:
      "Free guidance on wills, executors, probate, and challenging a will. Explains your options and points to next steps.",
    url: "https://www.citizensadvice.org.uk/family/death-and-wills/wills/",
    phone: "0800 144 8848",
    nations: ENGLAND_WALES,
  },
  {
    id: "hmcts-probate-registry",
    name: "Probate Registry helpline (HMCTS)",
    blurb:
      "Official court helpline for checking whether a grant of probate has been issued, ordering a copy of a will, or entering a caveat.",
    url: "https://www.gov.uk/applying-for-probate",
    phone: "0300 303 0648",
    nations: ENGLAND_WALES,
  },
  {
    id: "lawworks-clinics",
    name: "LawWorks — Free legal advice clinics",
    blurb:
      "Find a free volunteer solicitor clinic near you for initial advice on wills, estates, and civil disputes.",
    url: "https://www.lawworks.org.uk/legal-advice-individuals/find-legal-advice-clinic-near-you",
    nations: ENGLAND_WALES,
  },
  {
    id: "law-society-find-solicitor",
    name: "The Law Society — Find a Solicitor",
    blurb:
      "Official directory to search regulated wills, probate, and contentious probate solicitors across England and Wales.",
    url: "https://solicitors.lawsociety.org.uk/",
    nations: ENGLAND_WALES,
  },
];

const WILLS_PROBATE_TERMS_RE =
  /\b(?:probate|executor|beneficiary|intestacy|inheritance|estate\s+dispute|caveat|letters?\s+of\s+administration)\b/i;
const WILLS_PROBATE_STORY_RE = {
  test: (story: string) => WILL_NOUN_RE.test(story) || WILLS_PROBATE_TERMS_RE.test(story),
};

export function isWillsProbateStory(story?: string | null): boolean {
  return Boolean(story && WILLS_PROBATE_STORY_RE.test(story));
}

/**
 * Drop remits that do not fit a wills / probate story: company insolvency schemes,
 * and youth / child-only immigration doors. Match on role and audience, not brand names.
 */
export function filterOffTopicProbateServices(
  leads: FreeServiceLead[],
  story?: string | null,
): FreeServiceLead[] {
  if (!isWillsProbateStory(story)) return leads;
  return leads.filter((s) => {
    const hay = `${s.id || ""} ${s.name || ""} ${s.blurb || ""} ${s.url || ""}`.toLowerCase();
    if (/\b(insolvency|company rescue|company voluntary arrangement|liquidation)\b/.test(hay)) {
      return false;
    }
    // Child / youth immigration remits are the wrong audience for adult estate disputes.
    if (
      /\b(kids?|children|young people|youth)\b/.test(hay) &&
      /\b(immigration|asylum|visa|refuge|defense|defence)\b/.test(hay) &&
      !/\b(will|probate|estate|inherit)\b/.test(hay)
    ) {
      return false;
    }
    return true;
  });
}

export function freeServicesForKind(
  kind: DisputeKind | null | undefined,
  story?: string | null,
  nationHint?: UkGuideNation | null,
): FreeServiceLead[] {
  const nation: UkGuideNation =
    nationHint && nationHint !== "unknown" ? nationHint : detectGuideNation(story || "");
  const known = nation !== "unknown" ? nation : null;

  if (story && isSolicitorComplaintStory(story)) {
    const base = filterByNation(SOLICITOR_COMPLAINT_SERVICES, known);
    const local = known ? overlayFor(known, "solicitor_complaint") : [];
    return orderForNation(mergeFreeServiceLeads(local, base, FREE_SERVICES_LIMIT), known);
  }

  if (isWillsProbateStory(story)) {
    const base = filterByNation(WILLS_PROBATE_SERVICES, known);
    const fromGuides = filterOffTopicProbateServices(
      guideServicesFor(kind, nation, FREE_SERVICES_GUIDE_LIMIT, story),
      story,
    );
    const overlay = known ? overlayFor(known, kind || "general") : [];
    const merged =
      known && known !== "england"
        ? mergeFreeServiceLeads(overlay, mergeFreeServiceLeads(base, fromGuides, FREE_SERVICES_LIMIT), FREE_SERVICES_LIMIT)
        : mergeFreeServiceLeads(base, fromGuides, FREE_SERVICES_LIMIT);
    return orderForNation(filterOffTopicProbateServices(merged, story), known);
  }

  const understood = understandMatter(story || "");
  // Prefer understanding over a stale/general kind when the story is clear.
  const effectiveKind =
    kind && kind !== "general" ? kind : understood.disputeKind !== "general" ? understood.disputeKind : kind;

  const curated = filterByNation(curatedForKind(effectiveKind), known);
  // Nation overlays from the three official guides take priority for local accuracy.
  // The guides now carry ~400 specialist doors, tagged by topic; the story picks
  // specialist ones (e.g. immigration, domestic abuse) on top of the claim type.
  const fromGuides = guideServicesFor(effectiveKind, nation, FREE_SERVICES_GUIDE_LIMIT, story);
  const overlay = known ? overlayFor(known, effectiveKind || "general") : [];

  let merged: FreeServiceLead[];
  if (known && known !== "england") {
    // Wales / Scotland / NI: their own doors first, then whatever else covers them.
    const local = mergeFreeServiceLeads(overlay, fromGuides, FREE_SERVICES_LIMIT);
    merged = orderForNation(mergeFreeServiceLeads(local, curated, FREE_SERVICES_LIMIT), known);
  } else {
    // England / unknown: curated claim-type doors first, but always leave room for
    // the best guide matches so specialist charities can surface.
    const curatedHead = curated.slice(0, FREE_SERVICES_LIMIT - FREE_SERVICES_GUIDE_RESERVED);
    merged = mergeFreeServiceLeads(
      mergeFreeServiceLeads(curatedHead, fromGuides, FREE_SERVICES_LIMIT),
      curated.slice(curatedHead.length),
      FREE_SERVICES_LIMIT,
    );
  }
  // Drop doors that only apply once we know landlord type / eviction risk / etc.
  // Pass nation so Wales-only place portals (e.g. Cardiff Council) drop for England users.
  return filterServicesForUnderstanding(merged, understood, known);
}

/** Max free-advice doors per matter (was 8 before the full guide import). */
export const FREE_SERVICES_LIMIT = 10;
/** Guide doors considered per matter. */
export const FREE_SERVICES_GUIDE_LIMIT = 8;
/** Slots always kept for guide doors in England / unknown. */
export const FREE_SERVICES_GUIDE_RESERVED = 4;

export function mergeFreeServiceLeads(
  primary: FreeServiceLead[],
  extra: FreeServiceLead[],
  limit = 8,
): FreeServiceLead[] {
  const out: FreeServiceLead[] = [];
  const seen = new Set<string>();
  for (const s of [...primary, ...extra]) {
    const key = (s.url || s.id || s.name).toLowerCase().replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}
