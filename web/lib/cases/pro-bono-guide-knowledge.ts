/**
 * Signposting knowledge curated from the Pro Bono Week / Attorney General’s
 * Pro Bono Committee guides (England & Wales Nov 2025, Scotland Nov 2024,
 * Wales Nov 2024). Used to guide clients to free advice doors — not legal advice.
 *
 * Source PDFs: /public/guides/pro-bono-*.pdf
 * Official download hub: https://probonocommittee.uk/guide
 */
import type { DisputeKind } from "@/lib/cases/dispute-context";
import type { FreeServiceLead } from "@/lib/cases/free-services";
import {
  ALL_NATIONS,
  inferNationFromText,
  type Nation,
  type NationCoverage,
} from "@/lib/cases/nation";
import {
  normaliseUserStory,
  type MatterUnderstanding,
  understandMatter,
} from "@/lib/cases/understand-matter";
import type { GuideResourceTopic } from "@/lib/probono/guide-dataset";
import guideServicesData from "@/data/pro-bono-guide-services.json";

export type UkGuideNation = Nation | "unknown";

/** Topic tags shared with the structured guide dataset (lib/probono/guide-dataset.ts). */
export type GuideTopic = GuideResourceTopic;

export type GuideService = Omit<FreeServiceLead, "nations"> & {
  /** Authoring tags: a nation, or "uk" for UK-wide (all four nations incl. Northern Ireland). */
  nations: Array<Nation | "uk">;
  topics: GuideTopic[];
  guideSource: "england_wales_2025" | "scotland_2024" | "wales_2024";
  /** A = national/core door, B = specialist national, C = niche/local/info. Hand-curated entries count as A. */
  tier?: "A" | "B" | "C";
  /** Tier A national resource — surfaces first. */
  national?: boolean;
  eligibility?: string;
};

export const GUIDE_ATTRIBUTION = {
  title: "Guide to Pro Bono and Other Free Advice",
  hubUrl: "https://probonocommittee.uk/guide",
  englandWalesPdf: "/guides/pro-bono-england-wales-2025.pdf",
  scotlandPdf: "/guides/pro-bono-scotland-2024.pdf",
  walesPdf: "/guides/pro-bono-wales-2024.pdf",
  honestNote:
    "Free and pro bono help is limited — providers may have no capacity. Check the organisation’s website before you call. This map is guided by the Pro Bono Week directories; it is not legal advice and does not guarantee help.",
};

/**
 * Detect UK nation for guide selection from the client’s story / answers.
 * Thin wrapper over lib/cases/nation.ts (postcode, then unambiguous place names).
 */
export function detectGuideNation(text: string): UkGuideNation {
  return inferNationFromText(text).nation ?? "unknown";
}

/** Coverage for a guide entry: "uk" means all four nations. */
export function guideCoverage(entry: Pick<GuideService, "nations">): NationCoverage {
  if (entry.nations.includes("uk")) return ALL_NATIONS;
  return entry.nations.filter((n): n is Nation => n !== "uk");
}

export function nationLabel(nation: UkGuideNation): string {
  switch (nation) {
    case "scotland":
      return "Scotland";
    case "wales":
      return "Wales";
    case "england":
      return "England";
    case "northern_ireland":
      return "Northern Ireland";
    default:
      // Unknown nation still serves England doors; keep the label quiet.
      // The Scotland/Wales ask lives in guideSignpostNotes / a single qualifying question.
      return "England & Wales";
  }
}

function topicForKind(kind: DisputeKind | null | undefined): GuideTopic {
  switch (kind) {
    case "benefits":
      return "benefits";
    case "housing":
      return "housing";
    case "employment":
      return "employment";
    case "debt":
      return "debt";
    case "consumer":
      return "consumer";
    case "divorce":
      return "family";
    case "neighbour":
      return "neighbour";
    default:
      return "general";
  }
}

/** Prefer the understood case area over a coarse DisputeKind when they differ (e.g. immigration). */
function primaryTopicForMatter(
  kind: DisputeKind | null | undefined,
  understood: MatterUnderstanding,
): GuideTopic {
  const area = (understood.caseArea || "").toLowerCase();
  if (area === "immigration") return "immigration";
  if (area === "family") return "family";
  if (area === "housing") return "housing";
  if (area === "employment") return "employment";
  if (area === "debt") return "debt";
  if (area === "consumer") return "consumer";
  if (area === "benefits") return "benefits";
  if (area === "neighbour" || area === "antisocial") return "neighbour";
  return topicForKind(kind !== "general" ? kind : understood.disputeKind);
}

/** Tokens describing the specific problem (subtype + story cues), not just the broad area. */
function specificProblemTokens(understood: MatterUnderstanding, story: string): string[] {
  const bits = [
    understood.subtype || "",
    understood.matterLabel || "",
    understood.caseArea || "",
    understood.goal || "",
    story,
  ]
    .join(" ")
    .toLowerCase();
  const tokens = bits
    .split(/[^a-z0-9+]+/)
    .filter((t) => t.length > 2)
    .filter(
      (t) =>
        ![
          "the",
          "and",
          "for",
          "with",
          "that",
          "this",
          "from",
          "have",
          "been",
          "will",
          "what",
          "about",
          "after",
          "into",
          "they",
          "them",
          "their",
          "your",
          "you",
          "are",
          "was",
          "were",
          "not",
          "can",
          "cant",
          "dont",
          "wont",
          "my",
          "me",
          "i",
          "a",
          "an",
          "of",
          "to",
          "in",
          "on",
          "or",
          "is",
          "it",
          "other",
          "general",
          "help",
          "support",
          "advice",
          "service",
          "services",
          "legal",
          "free",
          "uk",
          "england",
          "wales",
          "scotland",
          "get",
          "who",
          "how",
          "when",
          "where",
          "which",
          "case",
          "area",
          "goal",
          "need",
          "wants",
          "want",
        ].includes(t),
    );
  // Prefer distinctive problem words first.
  const preferred = tokens.filter((t) =>
    /visa|refusal|removal|asylum|immig|refugee|migrant|parking|clamp|pcn|popla|bailiff|pip|sanction|universal|overtime|sacked|dismiss|repair|disrepair|door|contact|child|children|custody|mediation|debt|credit|ombudsman|tribunal/.test(
      t,
    ),
  );
  return [...new Set([...preferred, ...tokens])].slice(0, 40);
}

function serviceStructuredHay(s: GuideService): string {
  return `${(s.topics || []).join(" ")} ${s.blurb || ""} ${s.eligibility || ""} ${s.name || ""}`.toLowerCase();
}

/**
 * Eligibility that limits who the service helps. If the story does not establish that
 * audience, the service should rank lower or drop (handled by scoring / understanding).
 */
export function eligibilityAudienceMismatch(
  eligibility: string | null | undefined,
  story: string,
  understood?: MatterUnderstanding,
): boolean {
  const elig = (eligibility || "").toLowerCase().trim();
  if (!elig) return false;
  const t = `${story} ${understood?.normalisedStory || ""}`.toLowerCase();

  const motherOnly =
    /\bmothers?\b/.test(elig) && !/\bfathers?\b/.test(elig) && !/\bparents?\b/.test(elig);
  if (motherOnly && !/\b(mother|mum|mom|i am a (?:woman| mum|mom)|as a mother)\b/.test(t)) {
    return true;
  }
  const fatherOnly =
    /\bfathers?\b/.test(elig) && !/\bmothers?\b/.test(elig) && !/\bparents?\b/.test(elig);
  if (fatherOnly && !/\b(father|dad|i am a (?:man|dad|father)|as a father)\b/.test(t)) {
    return true;
  }
  if (/\bveterans?\b/.test(elig) && !/\b(veteran|armed forces|army|navy|raf|military)\b/.test(t)) {
    return true;
  }
  if (
    /\b(students?|undergraduates?)\b/.test(elig) &&
    !/\b(student|university|college|undergraduate)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(women|woman)\b/.test(elig) &&
    !/\b(men|man|anyone|all genders|parents?)\b/.test(elig) &&
    !/\b(woman|women|i am a (?:woman|girl)|female|mother|mum|mom|wife|girlfriend)\b/.test(t)
  ) {
    return true;
  }
  // Local-only eligibility without a matching place in the story.
  const local = elig.match(/\blocal service\s*[—–-]\s*([^.,;]+)/i);
  if (local?.[1]) {
    const place = local[1].trim().toLowerCase();
    const placeToken = place.split(/[^a-z0-9]+/).filter((x) => x.length > 2)[0];
    if (placeToken && !t.includes(placeToken)) return true;
  }
  return false;
}

function nationMatches(
  entry: GuideService,
  nation: UkGuideNation,
): boolean {
  const coverage = guideCoverage(entry);
  // Unknown nation → the England doors (the site's default). Welsh-, Scottish- and
  // NI-only doors are never shown until we know the user is there.
  if (nation === "unknown") return coverage.includes("england");
  return coverage.includes(nation);
}

/** Core national doors from the three guides. */
export const GUIDE_SERVICES: GuideService[] = [
  // —— General / find local ——
  {
    id: "guide-advicelocal",
    name: "Advicelocal",
    blurb:
      "Enter your postcode and topic to find free local advice organisations and online guidance (benefits, debt, housing, employment, and more).",
    url: "https://advicelocal.uk/",
    nations: ["england", "wales"],
    topics: ["general", "benefits", "housing", "employment", "debt", "family", "neighbour"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-advicenow",
    name: "Advicenow",
    blurb:
      "Plain-English guides on common legal processes — useful before or alongside speaking to an adviser.",
    url: "https://www.advicenow.org.uk/",
    nations: ["england", "wales"],
    topics: ["general", "benefits", "family", "debt", "consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-adviceuk",
    name: "AdviceUK — find a member",
    blurb:
      "Largest network of advice organisations across England, Scotland and Wales — many help with benefits, debt, housing and employment.",
    url: "https://www.adviceuk.org.uk/about/contact",
    nations: ["uk"],
    topics: ["general", "benefits", "debt", "housing", "employment"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-turn2us-finder",
    name: "Turn2us Advice Finder",
    blurb: "Search for local advice agencies and support near you.",
    url: "https://advicefinder.turn2us.org.uk/",
    nations: ["uk"],
    topics: ["general", "benefits", "debt"],
    guideSource: "england_wales_2025",
  },

  // —— Citizens Advice ——
  {
    id: "guide-citizens-advice",
    name: "Citizens Advice",
    blurb:
      "Free confidential advice on benefits, work, debt, housing, consumer and family. Start online, then use the national helpline or your local bureau.",
    url: "https://www.citizensadvice.org.uk/",
    phone: "0800 144 8844",
    nations: ["england", "wales"],
    topics: ["general", "benefits", "debt", "housing", "employment", "consumer", "family"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-cas",
    name: "Citizens Advice Scotland",
    blurb:
      "Free advice for people in Scotland — benefits, work, debt, consumer, housing, family, immigration and more. Helpline and local bureaux.",
    url: "https://www.citizensadvice.org.uk/scotland/",
    phone: "0800 028 1456",
    nations: ["scotland"],
    topics: ["general", "benefits", "debt", "housing", "employment", "consumer", "family"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-advicelink-cymru",
    name: "AdviceLink Cymru (Citizens Advice)",
    blurb:
      "Welsh Government-funded advice on housing, welfare benefits, debt, employment, education, immigration and discrimination. Prefer Welsh organisations for devolved law.",
    url: "https://advicelinkcymru.org.uk/",
    phone: "0800 702 2020",
    nations: ["wales"],
    topics: ["general", "housing", "benefits", "debt", "employment"],
    guideSource: "wales_2024",
  },

  // —— Law centres / clinics / pro bono ——
  {
    id: "guide-law-centres",
    name: "Law Centres Network",
    blurb:
      "Find a local law centre for free specialist advice and representation in social welfare law (housing, benefits, employment, discrimination, and more).",
    url: "https://www.lawcentres.org.uk/",
    nations: ["england", "wales"],
    topics: ["general", "housing", "benefits", "employment", "debt", "family"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-lawworks-clinics",
    name: "LawWorks Clinics Network",
    blurb:
      "Directory of free legal advice clinics staffed by volunteer solicitors — check what topics your local clinic covers.",
    url: "https://www.lawworks.org.uk/find-legal-advice/individuals/find-legal-advice-clinic",
    nations: ["england", "wales"],
    topics: ["general", "pro_bono", "debt", "employment", "family", "consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-advocate",
    name: "Advocate (Bar pro bono)",
    blurb:
      "The Bar’s pro bono charity — can find a volunteer barrister for suitable cases when legal aid is not available. Usually needs a referral after initial advice.",
    url: "https://weareadvocate.org.uk/",
    nations: ["england", "wales"],
    topics: ["general", "pro_bono", "benefits", "housing", "employment", "family"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-support-through-court",
    name: "Support Through Court",
    blurb:
      "Free practical and emotional support for people facing court without a lawyer (not legal advice).",
    url: "https://www.supportthroughcourt.org/",
    nations: ["england", "wales"],
    topics: ["general", "family", "neighbour", "debt", "consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-flsu",
    name: "Faculty of Advocates — Free Legal Services Unit",
    blurb:
      "Scotland’s advocate pro bono unit — free help from advocates in suitable cases where other funding is not available.",
    url: "https://www.advocates.org.uk/",
    nations: ["scotland"],
    topics: ["general", "pro_bono", "family", "housing", "benefits"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-shelter-scotland",
    name: "Shelter Scotland — Housing Law Service",
    blurb:
      "Housing and homelessness advice for Scotland, including specialist legal help where available.",
    url: "https://scotland.shelter.org.uk/",
    nations: ["scotland"],
    topics: ["housing"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-justright-scotland",
    name: "JustRight Scotland",
    blurb:
      "National law centre in Scotland — human rights, immigration, women’s rights and related social welfare work.",
    url: "https://www.justrightscotland.org.uk/",
    nations: ["scotland"],
    topics: ["general", "housing", "benefits", "family"],
    guideSource: "scotland_2024",
  },

  // —— Wales housing / devolved ——
  {
    id: "guide-shelter-cymru",
    name: "Shelter Cymru",
    blurb:
      "Housing advice for Wales — eviction, homelessness, disrepair and finding a place to live. Welsh rental law differs from England (Renting Homes Wales Act).",
    url: "https://sheltercymru.org.uk/",
    phone: "08000 495 495",
    nations: ["wales"],
    topics: ["housing"],
    guideSource: "wales_2024",
  },
  {
    id: "guide-law-gov-wales",
    name: "law.gov.wales",
    blurb:
      "Official plain-language overview of Welsh law — useful when housing, education or health & social care rules differ from England.",
    url: "https://law.gov.wales/",
    nations: ["wales"],
    topics: ["general", "housing"],
    guideSource: "wales_2024",
  },
  {
    id: "guide-wales-rent-arrears",
    name: "AdviceLink — private rent arrears (Wales)",
    blurb:
      "Dedicated line for private rent arrears advice in Wales via Citizens Advice / AdviceLink Cymru.",
    url: "https://advicelinkcymru.org.uk/",
    phone: "0808 278 7920",
    nations: ["wales"],
    topics: ["housing", "debt"],
    guideSource: "wales_2024",
  },

  // —— Benefits (E&W guide § Benefits) ——
  {
    id: "guide-gov-mandatory-reconsideration",
    name: "GOV.UK — Mandatory reconsideration",
    blurb: "Official steps to ask DWP to look at a benefit decision again.",
    url: "https://www.gov.uk/mandatory-reconsideration",
    nations: ["england", "wales", "scotland"],
    topics: ["benefits"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-gov-appeal-benefit",
    name: "GOV.UK — Appeal a benefit decision",
    blurb: "How to appeal to the tribunal after mandatory reconsideration.",
    url: "https://www.gov.uk/appeal-benefit-decision",
    nations: ["england", "wales", "scotland"],
    topics: ["benefits"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-help-to-claim-england",
    name: "Citizens Advice — Help to Claim (England)",
    blurb: "Free help applying for Universal Credit in England.",
    url: "https://www.citizensadvice.org.uk/benefits/universal-credit/",
    phone: "0800 144 8444",
    nations: ["england"],
    topics: ["benefits"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-help-to-claim-wales",
    name: "Citizens Advice — Help to Claim (Wales)",
    blurb: "Free help applying for Universal Credit in Wales.",
    url: "https://www.citizensadvice.org.uk/wales/benefits/",
    phone: "0800 0241 220",
    nations: ["wales"],
    topics: ["benefits"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-help-to-claim-scotland",
    name: "Citizens Advice — Help to Claim (Scotland)",
    blurb: "Free help applying for Universal Credit in Scotland.",
    url: "https://www.citizensadvice.org.uk/scotland/benefits/",
    phone: "0800 023 2581",
    nations: ["scotland"],
    topics: ["benefits"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-turn2us",
    name: "Turn2us",
    blurb:
      "Benefits entitlement calculator, grants search, and guidance for people in financial need.",
    url: "https://www.turn2us.org.uk/",
    phone: "0808 802 2000",
    nations: ["uk"],
    topics: ["benefits", "debt"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-fru",
    name: "Free Representation Unit (FRU)",
    blurb:
      "Free representation for some benefit appeals in the First-tier and Upper Tribunal (capacity limited; usually via referral).",
    url: "https://www.thefru.org.uk/",
    nations: ["england", "wales"],
    topics: ["benefits", "employment", "pro_bono"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-scope-benefits",
    name: "Scope helpline",
    blurb: "Advice and support for disabled people and families, including benefits.",
    url: "https://www.scope.org.uk/helpline",
    phone: "0808 800 3333",
    nations: ["uk"],
    topics: ["benefits"],
    guideSource: "england_wales_2025",
  },

  // —— Housing England ——
  {
    id: "guide-shelter-england",
    name: "Shelter England",
    blurb:
      "Free housing advice for England: repairs and disrepair, deposit problems, homelessness risk, and landlord duties.",
    url: "https://england.shelter.org.uk/get_help",
    phone: "0808 800 4444",
    nations: ["england"],
    topics: ["housing"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-justice-for-tenants",
    name: "Justice for Tenants",
    blurb:
      "Free advice and representation for tenants on disrepair and landlord repair failures. Does not replace an emergency homelessness call.",
    url: "https://www.justicefortenants.org/",
    phone: "020 3476 5548",
    nations: ["england", "wales"],
    topics: ["housing"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-housing-ombudsman",
    name: "Housing Ombudsman",
    blurb: "For many social landlords after you have completed their complaints process.",
    url: "https://www.housing-ombudsman.org.uk/",
    nations: ["england"],
    topics: ["housing"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-hlpas",
    name: "Housing Loss Prevention Advice Service",
    blurb:
      "Legal aid duty advice for people at risk of losing their home — see GOV.UK legal aid / possession hearing guidance.",
    url: "https://www.gov.uk/get-housing-loss-advice",
    nations: ["england", "wales"],
    topics: ["housing"],
    guideSource: "england_wales_2025",
  },

  // —— Employment ——
  {
    id: "guide-acas",
    name: "ACAS",
    blurb:
      "Free workplace rights guidance and Early Conciliation before most employment tribunal claims.",
    url: "https://www.acas.org.uk/",
    phone: "0300 123 1100",
    nations: ["england", "wales", "scotland"],
    topics: ["employment"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-lra-ni",
    name: "Labour Relations Agency",
    blurb: "Free workplace advice and conciliation in Northern Ireland (the NI equivalent of Acas).",
    url: "https://www.lra.org.uk/",
    nations: ["northern_ireland"],
    topics: ["employment"],
    guideSource: "england_wales_2025",
  },

  // —— Debt ——
  {
    id: "guide-national-debtline",
    name: "National Debtline",
    blurb: "Free debt advice — budgets, creditors and formal options explained.",
    url: "https://www.nationaldebtline.org/",
    phone: "0808 808 4000",
    nations: ["england", "wales", "scotland"],
    topics: ["debt"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-stepchange",
    name: "StepChange",
    blurb: "Free debt charity — repayment plans and breathing-space style support.",
    url: "https://www.stepchange.org/",
    nations: ["uk"],
    topics: ["debt"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-money-advice-scotland",
    name: "Money Advice Scotland",
    blurb: "Scotland-focused money and debt guidance and signposting.",
    url: "https://www.moneyadvicescotland.org.uk/",
    nations: ["scotland"],
    topics: ["debt"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-ca-debt-helpline",
    name: "Citizens Advice debt helpline",
    blurb: "Debt advice via Citizens Advice (England & Wales) — also webchat on their site.",
    url: "https://www.citizensadvice.org.uk/debt-and-money/",
    phone: "0800 240 4420",
    nations: ["england", "wales"],
    topics: ["debt"],
    guideSource: "england_wales_2025",
  },

  // —— Consumer ——
  {
    id: "guide-ca-consumer",
    name: "Citizens Advice consumer helpline",
    blurb: "Consumer rights help for goods and services problems.",
    url: "https://www.citizensadvice.org.uk/consumer/",
    phone: "0808 223 1133",
    nations: ["england", "wales"],
    topics: ["consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-resolver",
    name: "Resolver",
    blurb: "Free tool to complain to traders and keep a clear timeline.",
    url: "https://www.resolver.co.uk/",
    nations: ["uk"],
    topics: ["consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-fos",
    name: "Financial Ombudsman Service",
    blurb: "For many bank, insurance, and finance complaints after the firm’s final response.",
    url: "https://www.financial-ombudsman.org.uk/",
    nations: ["uk"],
    topics: ["debt", "consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-advice-direct-scotland",
    name: "Advice Direct Scotland",
    blurb: "Free consumer and money advice for people in Scotland.",
    url: "https://advicedirect.scot/",
    nations: ["scotland"],
    topics: ["consumer", "debt", "general"],
    guideSource: "scotland_2024",
  },

  // —— Family ——
  {
    id: "guide-family-mediation",
    name: "Family Mediation Council — find a mediator",
    blurb:
      "Search for family mediators if you want to agree children or money arrangements without a contested hearing.",
    url: "https://www.familymediationcouncil.org.uk/find-local-mediator/",
    nations: ["england", "wales"],
    topics: ["family"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-gingerbread",
    name: "Gingerbread",
    blurb: "Support and advice for single parents, including benefits and tax credits.",
    url: "https://www.gingerbread.org.uk/",
    nations: ["uk"],
    topics: ["family", "benefits"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-relationships-scotland",
    name: "Relationships Scotland",
    blurb: "Family mediation and relationship support across Scotland.",
    url: "https://www.relationships-scotland.org.uk/",
    nations: ["scotland"],
    topics: ["family"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-scottish-mediation",
    name: "Scottish Mediation",
    blurb: "Find a mediator in Scotland.",
    url: "https://www.scottishmediation.org.uk/",
    nations: ["scotland"],
    topics: ["family", "neighbour", "general"],
    guideSource: "scotland_2024",
  },

  // —— Neighbours ——
  {
    id: "guide-local-council-asb",
    name: "Your local council",
    blurb: "Noise and antisocial behaviour teams can investigate before you pay for private letters.",
    nations: ["uk"],
    topics: ["neighbour"],
    guideSource: "england_wales_2025",
  },

  // —— Wills / probate ——
  {
    id: "guide-ca-wills-probate",
    name: "Citizens Advice — Wills and probate",
    blurb:
      "Free guidance on wills, executors, probate, and challenging a will. Explains your options and points to next steps.",
    url: "https://www.citizensadvice.org.uk/family/death-and-wills/wills/",
    phone: "0800 144 8848",
    nations: ["england", "wales"],
    topics: ["bereavement", "family"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-hmcts-probate",
    name: "Probate Registry helpline (HMCTS)",
    blurb:
      "Official court helpline for checking whether a grant of probate has been issued, ordering a copy of a will, or entering a caveat.",
    url: "https://www.gov.uk/applying-for-probate",
    phone: "0300 303 0648",
    nations: ["england", "wales"],
    topics: ["bereavement"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-law-society-find",
    name: "The Law Society — Find a Solicitor",
    blurb:
      "Official directory to search regulated wills, probate, and contentious probate solicitors across England and Wales.",
    url: "https://solicitors.lawsociety.org.uk/",
    nations: ["england", "wales"],
    topics: ["bereavement", "general"],
    guideSource: "england_wales_2025",
  },

  // —— Solicitor complaints ——
  {
    id: "guide-legal-ombudsman",
    name: "Legal Ombudsman",
    blurb:
      "For poor service, delays, communication failures, lost papers, or bill disputes after you have complained to the firm (or waited 8 weeks).",
    url: "https://www.legalombudsman.org.uk/how-to-complain/",
    phone: "0300 555 0333",
    nations: ["england", "wales"],
    topics: ["solicitor_complaint"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-sra-report",
    name: "Solicitors Regulation Authority (SRA)",
    blurb:
      "Report serious conduct concerns: dishonesty, misuse of money, discrimination, or rule breaches. Not for ordinary delays or fee arguments.",
    url: "https://www.sra.org.uk/consumers/problems/report-solicitor/",
    nations: ["england", "wales"],
    topics: ["solicitor_complaint"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-govuk-complain-legal",
    name: "GOV.UK — Complain about a legal adviser",
    blurb: "Official overview of the firm’s complaints process first, then Legal Ombudsman if unresolved.",
    url: "https://www.gov.uk/complain-about-legal-adviser",
    nations: ["england", "wales"],
    topics: ["solicitor_complaint"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-slcc",
    name: "Scottish Legal Complaints Commission",
    blurb: "Handles service complaints about Scottish solicitors after you have complained to the firm.",
    url: "https://www.scottishlegalcomplaints.org.uk/",
    nations: ["scotland"],
    topics: ["solicitor_complaint"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-lawscot-complaints",
    name: "Law Society of Scotland",
    blurb: "Regulates Scottish solicitors and takes conduct concerns.",
    url: "https://www.lawscot.org.uk/",
    nations: ["scotland"],
    topics: ["solicitor_complaint", "general"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-lawsoc-ni",
    name: "Law Society of Northern Ireland",
    blurb: "Regulates solicitors in Northern Ireland and takes complaints.",
    url: "https://lawsoc-ni.org/",
    nations: ["northern_ireland"],
    topics: ["solicitor_complaint", "general"],
    guideSource: "england_wales_2025",
  },

  // —— Northern Ireland front doors (tagged; not a per-matter shortlist) ——
  {
    id: "guide-law-centre-ni",
    name: "Law Centre NI",
    blurb: "Free legal advice on benefits, employment, housing and more in Northern Ireland.",
    url: "https://www.lawcentreni.org/",
    nations: ["northern_ireland"],
    topics: ["general", "benefits", "employment", "housing", "debt"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-advice-ni",
    name: "Advice NI",
    blurb: "Independent advice network across Northern Ireland.",
    url: "https://www.adviceni.net/",
    nations: ["northern_ireland"],
    topics: ["general", "benefits", "debt", "housing", "employment", "consumer"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-housing-rights-ni",
    name: "Housing Rights",
    blurb: "Free housing advice in Northern Ireland.",
    url: "https://www.housingrights.org.uk/housing-advice",
    nations: ["northern_ireland"],
    topics: ["housing"],
    guideSource: "england_wales_2025",
  },
  {
    id: "guide-nidirect-legal-aid",
    name: "nidirect — legal aid",
    blurb: "Official guide to legal aid in Northern Ireland.",
    url: "https://www.nidirect.gov.uk/articles/legal-aid-information",
    nations: ["northern_ireland"],
    topics: ["legal_aid", "general"],
    guideSource: "england_wales_2025",
  },

  // —— Scotland public services / legal aid ——
  {
    id: "guide-slab",
    name: "Scottish Legal Aid Board",
    blurb: "Runs legal aid in Scotland and lists solicitors who do legal aid work.",
    url: "https://www.slab.org.uk/",
    nations: ["scotland"],
    topics: ["legal_aid", "general"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-mygov-legal-aid",
    name: "mygov.scot — legal aid",
    blurb: "The Scottish Government's guide to who can get legal aid.",
    url: "https://www.mygov.scot/legal-aid",
    nations: ["scotland"],
    topics: ["legal_aid", "general"],
    guideSource: "scotland_2024",
  },
  {
    id: "guide-spso",
    name: "Scottish Public Services Ombudsman",
    blurb: "Final stage for complaints about councils and social landlords in Scotland.",
    url: "https://www.spso.org.uk/",
    nations: ["scotland"],
    topics: ["housing", "neighbour", "general"],
    guideSource: "scotland_2024",
  },
];

type SlimGuideService = {
  id: string;
  name: string;
  blurb: string;
  topics: GuideTopic[];
  nations: Nation[];
  tier: "A" | "B" | "C";
  url?: string;
  phone?: string;
  eligibility?: string;
  national?: boolean;
  guideSource: GuideService["guideSource"];
};

function toGuideNations(nations: Nation[]): GuideService["nations"] {
  // All four nations → "uk" (UK-wide); otherwise keep the exact coverage, Northern Ireland included.
  if (ALL_NATIONS.every((n) => nations.includes(n))) return ["uk"];
  return [...nations];
}

/**
 * Every other free, public resource from the three guides (generated from
 * data/pro-bono-guide-resources.json; excludes entries already curated above
 * or elsewhere in the results). ~320 entries.
 */
export const GUIDE_DATASET_SERVICES: GuideService[] = (
  (guideServicesData as { services: SlimGuideService[] }).services
).map((s) => ({
  id: s.id,
  name: s.name,
  blurb: s.eligibility ? `${s.blurb} Who it's for: ${s.eligibility.replace(/\.$/, "")}.` : s.blurb,
  url: s.url,
  phone: s.phone,
  nations: toGuideNations(s.nations),
  topics: s.topics,
  guideSource: s.guideSource,
  tier: s.tier,
  national: Boolean(s.national),
  eligibility: s.eligibility,
}));

/** Hand-curated doors + the full guide dataset. */
export function allGuideServices(): GuideService[] {
  return [...GUIDE_SERVICES.map((s) => ({ ...s, tier: s.tier ?? ("A" as const) })), ...GUIDE_DATASET_SERVICES];
}

/** Specialist topics detected from the client's own words (beyond the coarse DisputeKind). */
const TOPIC_PATTERNS: Array<[GuideTopic, RegExp]> = [
  ["immigration", /\b(immigration|asylum|visa|refugee|home office|leave to remain|settlement|citizenship|deport|euss|settled status|windrush|brp|nrpf|no recourse)\b/i],
  ["domestic_abuse", /\b(domestic (abuse|violence)|abusive (partner|husband|wife|ex)|coercive control|non[- ]molestation|occupation order|stalk(ing|er)|forced marriage|honour[- ]based|revenge porn|intimate image|economic abuse)\b/i],
  ["children", /\b(child(ren)?|kid|son|daughter|custody|contact with my|child arrangements|social services|care proceedings|in care|foster|adoption|school)\b/i],
  ["family", /\b(divorce|separat|custody|child arrangements|child maintenance|cafcass|mediation|family court|parental)\b/i],
  ["crime", /\b(arrest|police|charged|caution|criminal|prosecut|magistrates|crown court|offence|victim of crime|witness|youth court|conviction)\b/i],
  ["prisoners", /\b(prison|prisoner|probation|parole|in custody|jail|criminal record|dbs check)\b/i],
  ["discrimination", /\b(discriminat|racis|racial|islamophob|antisemit|homophob|transphob|hate crime|equality act|harass(ment)? because)\b/i],
  ["disability", /\b(disab|pip\b|personal independence|dla\b|reasonable adjustment|wheelchair|deaf|blind|autis|learning difficult)\b/i],
  ["education", /\b(school|exclusion|excluded|send\b|ehcp|special educational|university|college|student|tribunal.*send)\b/i],
  ["health", /\b(nhs|hospital|gp\b|doctor|clinical negligence|medical negligence|misdiagnos|patient|treatment)\b/i],
  ["clinical_negligence", /\b(clinical negligence|medical negligence|misdiagnos|surgery went wrong|botched)\b/i],
  ["mental_health", /\b(mental health|sectioned|mental health act|depress|anxiety|psychiatr|capacity|court of protection)\b/i],
  ["social_care", /\b(social care|care home|carer|care package|community care|care assessment|council care)\b/i],
  ["older_people", /\b(elderly|older (person|people|relative)|pensioner|my (mum|dad|parent) is \d{2}|care home)\b/i],
  ["bereavement", /\b(died|death|bereave|funeral|inquest|coroner|probate|my will|a will|wills|estate of)\b/i],
  ["inquest", /\b(inquest|coroner|death in custody)\b/i],
  ["veterans", /\b(veteran|armed forces|army|navy|raf\b|military|service personnel|war pension)\b/i],
  ["human_rights", /\b(human rights|judicial review|public law|protest|article \d|echr|civil liberties)\b/i],
  ["cost_of_living", /\b(food bank|foodbank|can'?t afford (food|bills|to eat)|cost of living|emergency (food|grant)|household support fund|hardship)\b/i],
  ["tax", /\b(hmrc|tax (bill|credit|return|debt)|self[- ]assessment|income tax)\b/i],
  ["business", /\b(my (business|company|shop)|sole trader|director|limited company|insolven)\b/i],
  ["planning", /\b(planning (permission|application|appeal)|planning officer)\b/i],
  ["environment", /\b(pollution|environmental|contaminat)\b/i],
  ["driving", /\b(parking|pcn|car crash|road (traffic|accident)|driving|motor)\b/i],
  ["data_protection", /\b(data protection|gdpr|subject access|personal data)\b/i],
  [
    "solicitor_complaint",
    /\b(complain(?:t|ed|ing)? about (?:my|a|the) (?:solicitor|lawyer)|(?:solicitor|lawyer) (?:overcharged|ignored|negligen|lost|missed|delayed)|unhappy with (?:my|a|the) (?:solicitor|lawyer)|poor service from (?:my|a|the) (?:solicitor|lawyer))\b/i,
  ],
  ["courts", /\b(court hearing|small claims|litigant in person|represent myself|tribunal hearing|county court)\b/i],
  ["employment", /\b(employer|dismiss|sacked|redundan|tribunal|wages|grievance|zero[- ]hours)\b/i],
  ["housing", /\b(landlord|evict|tenan|homeless|rent|deposit|repairs?|mould|mold|damp|disrepair|section 21|council housing|front door|back door|boiler)\b/i],
  ["benefits", /\b(universal credit|benefit|pip\b|esa\b|dwp|sanction|mandatory reconsideration)\b/i],
  ["debt", /\b(debt|bailiff|enforcement agent|arrears|ccj|bankrupt|iva\b|creditor|loan)\b/i],
  ["consumer", /\b(refund|faulty|consumer|retailer|trader|airline|energy (bill|supplier)|broadband)\b/i],
];

export function detectGuideTopics(text: string | null | undefined): GuideTopic[] {
  // Fuzzy lexicon normalisation so messy spellings still hit topic stems.
  const t = normaliseUserStory(text || "");
  if (!t.trim()) return [];
  const out: GuideTopic[] = [];
  for (const [topic, re] of TOPIC_PATTERNS) {
    if (re.test(t) && !out.includes(topic)) out.push(topic);
  }
  return out;
}

const TIER_SCORE: Record<"A" | "B" | "C", number> = { A: 3, B: 2, C: 0 };

/**
 * Guide doors for a matter: understood area + subtype matched against structured
 * topics, categories (via topics), eligibility, and blurb; nation-gated via the
 * `nations` field (not brand-name demotions).
 */
export function guideServicesFor(
  kind: DisputeKind | null | undefined,
  nation: UkGuideNation,
  limit = 6,
  story?: string | null,
  understoodHint?: MatterUnderstanding | null,
): FreeServiceLead[] {
  const text = story || "";
  const understood = understoodHint || understandMatter(text);
  const topic = primaryTopicForMatter(kind, understood);
  const detected = detectGuideTopics(text);
  // Specialist story topics (solicitor complaint, immigration, DA…) rank with the claim type.
  const storyTopics = detected.filter((t) => t !== topic);
  const primaryTopics = new Set<GuideTopic>([topic, ...storyTopics.slice(0, 3)]);
  const solicitorComplaint = storyTopics.includes("solicitor_complaint") || isSolicitorComplaintStorySafe(text);
  const domesticAbuse = storyTopics.includes("domestic_abuse") || primaryTopics.has("domestic_abuse");
  const problemTokens = specificProblemTokens(understood, text);
  const subtype = (understood.subtype || "").toLowerCase();
  const parkingProblem = /parking|clamp|pcn|penalty charge|private land/.test(subtype) || /parking|clamp|pcn/.test(text.toLowerCase());
  const immigrationProblem = topic === "immigration" || understood.caseArea === "immigration";
  const childContactProblem =
    /child arrangements|contact|custody/.test(subtype) ||
    (understood.caseArea === "family" && /\b(kids?|children|child)\b/.test(text.toLowerCase()) && !domesticAbuse);
  const probateProblem =
    storyTopics.includes("bereavement") ||
    /\b(will|probate|estate|executor|intestacy)\b/i.test(text);

  const scored = allGuideServices()
    .filter((s) => nationMatches(s, nation))
    .map((s) => {
      let score = 0;
      const hay = serviceStructuredHay(s);
      if (eligibilityAudienceMismatch(s.eligibility, text, understood)) {
        return { s, score: 0 };
      }
      // Mirror understanding remit gates so filtered specialists do not consume top slots.
      if (guideRemitMismatch(hay, text, understood)) {
        return { s, score: 0 };
      }

      const kindHit = s.topics.includes(topic);
      const storyHits = storyTopics.filter((t) => s.topics.includes(t)).length;
      const anyPrimary = s.topics.some((t) => primaryTopics.has(t));
      const solicitorHit = s.topics.includes("solicitor_complaint");
      if (kindHit) score += 5;
      score += Math.min(storyHits, 2) * 5;

      // Specific-problem overlap with structured blurb / eligibility / topics.
      let problemHits = 0;
      for (const tok of problemTokens) {
        if (tok.length < 4) continue;
        if (hay.includes(tok)) problemHits += 1;
      }
      score += Math.min(problemHits, 6) * 3;

      if (solicitorComplaint) {
        // Solicitor-complaint stories: specialist complaint doors first, then general front doors.
        if (solicitorHit) score += 12;
        else if (!s.topics.includes("general") && !s.topics.includes("legal_aid") && !s.topics.includes("pro_bono")) {
          return { s, score: 0 };
        } else {
          score += 1;
        }
      } else if (!kindHit && storyHits === 0 && problemHits === 0) {
        // Off-topic: only generic front doors may fill the list.
        if (!s.topics.includes("general") && !s.topics.includes("legal_aid") && !s.topics.includes("pro_bono")) {
          return { s, score: 0 };
        }
        score += 1;
      } else if (!kindHit && storyHits === 0 && problemHits > 0) {
        // Weak token overlap alone must not promote an unrelated specialist remit.
        const onlyForeignSpecialist =
          s.topics.length > 0 &&
          s.topics.every((t) => t !== "general" && t !== "legal_aid" && t !== "pro_bono" && t !== topic);
        if (onlyForeignSpecialist && problemHits < 3) {
          return { s, score: 0 };
        }
        score += Math.min(problemHits, 2);
      } else if (s.topics.includes("general") || s.topics.includes("pro_bono") || s.topics.includes("legal_aid")) {
        // Broad hubs stay available but lose to specialists with problem overlap.
        score += problemHits > 0 ? 1 : 0;
      }

      // Narrow topic specialist for this area beats multi-topic consumer hubs.
      if (s.topics.length === 1 && primaryTopics.has(s.topics[0]!)) {
        score += 8;
      } else if (s.topics.length <= 2 && s.topics.some((t) => primaryTopics.has(t) && t !== "general")) {
        score += 4;
      }

      // Help-to-claim / new UC claim remits lose to decision-challenge doors for sanctions / PIP refusals.
      if (
        (understood.caseArea === "benefits" || topic === "benefits") &&
        /\b(help to claim|applying for universal credit)\b/.test(hay) &&
        /\b(sanction|refused|scored|0 points|mandatory reconsideration|pip decision)\b/.test(
          `${subtype} ${text}`.toLowerCase(),
        ) &&
        !/\b(new claim|apply(?:ing)? for (?:universal credit|uc)|first claim|help to claim)\b/.test(text.toLowerCase())
      ) {
        return { s, score: 0 };
      }

      // Parking / motoring: require problem fit; demote unrelated consumer remits.
      if (parkingProblem) {
        const parkingFit = /\b(parking|pcn|clamp|motoring|vehicle|car park|traffic|penalty charge|bailiff|enforcement)\b/.test(
          hay,
        );
        const unrelatedConsumerRemit =
          /\b(water (?:company|bill)|sewerage|double glazing|conservatory|broadband|energy supplier|ofgem|ofcom|flight|holiday|atol)\b/.test(
            hay,
          );
        if (parkingFit) score += 14;
        if (unrelatedConsumerRemit && !parkingFit) return { s, score: 0 };
        if (kindHit && !parkingFit && problemHits < 2) score -= 8;
      }

      // Immigration: prefer immigration-tagged doors; demote remits with no immigration cues.
      if (immigrationProblem) {
        const immFit = /\b(immig|asylum|visa|refugee|migrant|home office|leave to remain|deport|removal)\b/.test(hay);
        if (immFit || s.topics.includes("immigration")) score += 14;
        if (!immFit && !s.topics.includes("immigration") && !s.topics.includes("general") && !s.topics.includes("legal_aid")) {
          return { s, score: 0 };
        }
        if (!immFit && (s.topics.includes("general") || s.topics.includes("pro_bono"))) score -= 2;
      }

      // Domestic abuse: specialist DA remits beat generic family mediation / parenting doors.
      if (domesticAbuse) {
        const daFit =
          s.topics.includes("domestic_abuse") ||
          /\b(domestic abuse|non[- ]molestation|coercive control|refuge|economic abuse|forced marriage|honour)\b/.test(
            hay,
          );
        if (daFit) score += 16;
        if (/\b(family mediation|parenting|bonding with your new baby|sexual health)\b/.test(hay) && !daFit) {
          score -= 12;
        }
        if (!daFit && !s.topics.includes("general") && !s.topics.includes("family") && !s.topics.includes("legal_aid")) {
          return { s, score: 0 };
        }
      }

      // Child contact: prefer mediation / parenting / children topics over finance-only family doors.
      if (childContactProblem) {
        const contactFit = /\b(child|children|contact|custody|parenting|mediation|arrangements|family court)\b/.test(hay);
        if (contactFit) score += 6;
        if (
          /\b(divorce|financ|money arrangement)\b/.test(hay) &&
          !contactFit &&
          !/\b(child|children|mediation)\b/.test(hay)
        ) {
          score -= 6;
        }
      }

      // Wills / probate: prefer probate / estate / clinic remits over unrelated bereavement charities.
      if (probateProblem) {
        const probateFit = /\b(probate|will|wills|estate|executor|inherit|letters of administration|lawworks|free legal advice clinic)\b/.test(
          hay,
        );
        const wrongAudience =
          /\b(insolvency|liquidation|asylum|refugee|immigration|cancer support|kids? in need|child death|murdered|homicide|learning disabilit)\b/.test(
            hay,
          ) && !probateFit;
        if (probateFit) score += 12;
        if (s.topics.includes("pro_bono") || s.topics.includes("legal_aid")) score += 6;
        if (wrongAudience) return { s, score: 0 };
      }

      if (s.topics.includes("pro_bono") && topic === "general" && storyHits === 0 && problemHits === 0) {
        score += 2;
      }
      if (solicitorComplaint && !anyPrimary && !s.topics.includes("general") && !solicitorHit) {
        return { s, score: 0 };
      }

      score += TIER_SCORE[s.tier ?? "A"];
      if (s.national) score += 1;
      // Prefer nation-specific over UK-wide when nation known (structured `nations` only).
      if (nation !== "unknown" && nationMatches(s, nation)) {
        const coverage = guideCoverage(s);
        if (coverage.length === 1) score += 4;
        else if (coverage.length < ALL_NATIONS.length) score += 2;
      }
      // England users: prefer doors that include England and are not Wales/Scotland-only.
      // nationMatches already drops Wales-only / Scotland-only when nation is England.
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const out: FreeServiceLead[] = [];
  const seen = new Set<string>();
  // Dedupe by id only here. Host-level collapse happens after eligibility / remit
  // filters so a dropped Help-to-Claim door does not erase Citizens Advice benefits.
  for (const { s } of scored) {
    const key = (s.id || s.name).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: s.id,
      name: s.name,
      blurb: s.blurb,
      url: s.url,
      phone: s.phone,
      nations: guideCoverage(s),
      topics: s.topics,
      eligibility: s.eligibility,
    });
    if (out.length >= limit) break;
  }
  return out;
}

function isSolicitorComplaintStorySafe(story: string): boolean {
  try {
    // Lazy require pattern avoided: use the same light heuristics as TOPIC_PATTERNS.
    return /\b(complain(?:t|ed|ing)? about (?:my|a|the) (?:solicitor|lawyer)|(?:solicitor|lawyer) (?:overcharged|ignored|negligen|lost|missed|delayed))\b/i.test(
      story,
    );
  } catch {
    return false;
  }
}

/**
 * Structured remit / audience mismatches that should not occupy ranking slots.
 * Aligns with filterServicesForUnderstanding so Who can help keeps usable front doors.
 */
function guideRemitMismatch(hay: string, story: string, understood: MatterUnderstanding): boolean {
  const t = story.toLowerCase();
  // Gov information pages are not adviser doors (CLA-style helplines excepted).
  if (
    /\b(gov\.uk|mygov\.scot|nidirect)\b/.test(hay) &&
    !/\b(civil legal advice|\bcla\b|helpline|advice line|adviceline|0800|0345)\b/.test(hay)
  ) {
    return true;
  }
  if (/\b(for advisers|advisers in not-for-profit|advice line is for advisers)\b/.test(hay)) return true;
  if (/\b(sports? persons?|sport tribunals?|athletes?)\b/.test(hay) && !/\b(sport|athlete|football|rugby)\b/.test(t)) {
    return true;
  }
  if (/\b(deaf(?:ness|ened)?|childhood deafness)\b/.test(hay) && !/\b(deaf|hearing)\b/.test(t)) return true;
  if (/\b(dementia|alzheimer)\b/.test(hay) && !/\b(dementia|alzheimer)\b/.test(t)) return true;
  if (
    /\b(armed forces community|members of the armed forces|veterans?)\b/.test(hay) &&
    !/\b(veteran|armed forces|army|navy|raf|military)\b/.test(t)
  ) {
    return true;
  }
  if (/\b(modern slavery|human trafficking)\b/.test(hay) && !/\b(slavery|traffick|exploit)\b/.test(t)) return true;
  if (/\b(no recourse to public funds|nrpf)\b/.test(hay) && !/\b(no recourse|nrpf|public funds)\b/.test(t)) {
    return true;
  }
  if (
    /\b(town planning|planning advice|planning permission|volunteer planners)\b/.test(hay) &&
    !/\b(planning|permission|extension|development)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(child abduction|abduct(?:ed|ion)|international child)\b/.test(hay) &&
    !/\b(abduct|kidnap|taken abroad|overseas|hague)\b/.test(t)
  ) {
    return true;
  }
  if (
    (understood.caseArea === "benefits" || understood.disputeKind === "benefits") &&
    /sanction/i.test(understood.subtype || t) &&
    /\b(disabilit(?:y|ies)|disabled people|dementia|deaf(?:ness)?)\b/.test(hay) &&
    !/\b(disab|pip\b|dla\b|personal independence|health condition)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\bmothers?\b/.test(hay) &&
    !/\bfathers?\b/.test(hay) &&
    !/\bparents?\b/.test(hay) &&
    /who it'?s for|living apart from (?:their|her) children|mothers living apart/i.test(hay) &&
    !/\b(mother|mum|mom)\b/.test(t)
  ) {
    return true;
  }
  // Community / language-specific centres need a matching cue in the story.
  if (
    /\b(chinese|filipino|east european|latin american|polish|romanian|tamil)\b/.test(hay) &&
    !/\b(chinese|filipino|east european|latin american|polish|romanian|tamil|interpreter|translation)\b/.test(t)
  ) {
    return true;
  }
  // Rough-sleeping / homelessness-only remits are wrong for a pure repair story.
  // Keep dual housing advisers whose blurb also covers repairs / tenants.
  if (
    understood.signals.repairIssue &&
    !understood.signals.homelessnessRisk &&
    !/\b(homeless|rough sleep|nowhere to (?:go|stay)|sofa surf)\b/.test(t) &&
    /\b(rough sleep(?:ing|er)|streetlink|night shelter|st mungo)\b/.test(hay) &&
    !/\b(repair|disrepair|tenant advice|landlord|housing advice)\b/.test(hay)
  ) {
    return true;
  }
  if (
    /\b(child (?:abuse|protection|sexual)|nspcc|stop it now|safeguarding children)\b/.test(hay) &&
    !/\b(abuse|safeguard|hurt (?:my|the) (?:child|kid)|sexual|groom)\b/.test(t)
  ) {
    return true;
  }
  if (/\b(blind(?:ness)?|visually impair|rnib)\b/.test(hay) && !/\b(blind|visually impair|sight loss|eye)\b/.test(t)) {
    return true;
  }
  if (
    /\b(lgbt|lgbtq|lesbian|gay|bisexual|trans(?:gender)?|rainbow migration)\b/.test(hay) &&
    !/\b(lgbt|lgbtq|lesbian|gay|bisexual|trans(?:gender)?|rainbow)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(maternity|pregnant|pregnancy)\b/.test(hay) &&
    !/\b(pregnan|maternity|baby|birth|mother-to-be)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(sexual health|sti\b|contraception|genitourinary)\b/.test(hay) &&
    !/\b(sexual health|sti\b|contraception|sexually transmitted)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(child death|death of a child|homicide|murdered)\b/.test(hay) &&
    !/\b(child (?:died|death)|murder|homicide|killed)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(youth advocacy|national youth|for young people|nyas)\b/.test(hay) &&
    !understood.signals.youthMentioned &&
    !/\b(young person|teenager|under.?18)\b/.test(t)
  ) {
    return true;
  }
  if (/\b(torture|trauma from torture)\b/.test(hay) && !/\b(torture|persecut|trauma)\b/.test(t)) return true;
  if (/\b(gambling|gamcare)\b/.test(hay) && !/\b(gambl|betting|casino)\b/.test(t)) return true;
  if (
    /\b(older people|elder abuse|hourglass)\b/.test(hay) &&
    !/\b(older|elderly|elder|pensioner|grandparent)\b/.test(t)
  ) {
    return true;
  }
  if (/\b(penal reform|prisoners?|howard league)\b/.test(hay) && !/\b(prison|inmate|custody|sentence)\b/.test(t)) {
    return true;
  }
  if (
    /\b(home education|education otherwise|elective home education)\b/.test(hay) &&
    !/\b(home educat|home school|education otherwise)\b/.test(t)
  ) {
    return true;
  }
  if (
    /\b(water (?:company|bill)|sewerage|consumer council for water)\b/.test(hay) &&
    understood.caseArea !== "consumer" &&
    !/\b(water|sewer|sewage|throttle|supply)\b/.test(t)
  ) {
    return true;
  }
  return false;
}

export function guideSignpostNotes(nation: UkGuideNation): string[] {
  const notes = [
    GUIDE_ATTRIBUTION.honestNote,
    "Start with free front-line advice (Citizens Advice, law centres, specialist charities) before paying privately.",
  ];
  if (nation === "wales") {
    notes.push(
      "In Wales, housing, education and health & social care law can differ from England — prefer Welsh organisations where possible (and say you are in Wales on any referral).",
    );
  }
  if (nation === "scotland") {
    notes.push(
      "Scotland has its own legal system and legal aid rules — use Scottish services (Citizens Advice Scotland, Scottish law centres, mygov.scot) rather than England-only routes.",
    );
  }
  if (nation === "northern_ireland") {
    notes.push(
      "Northern Ireland has its own legal system and legal aid, which our guides don't cover yet — see nidirect, Law Centre NI and Advice NI.",
    );
  }
  if (nation === "unknown") {
    notes.push(
      "If you live in Scotland or Wales, say so — the free-advice map changes (devolved law and different national networks).",
    );
  }
  return notes;
}

export function pdfForNation(nation: UkGuideNation): { label: string; href: string } {
  if (nation === "scotland") {
    return { label: "Scotland free advice guide (PDF)", href: GUIDE_ATTRIBUTION.scotlandPdf };
  }
  if (nation === "wales") {
    return { label: "Wales free advice guide (PDF)", href: GUIDE_ATTRIBUTION.walesPdf };
  }
  if (nation === "northern_ireland") {
    return { label: "Pro Bono Week guides (none for Northern Ireland yet)", href: GUIDE_ATTRIBUTION.hubUrl };
  }
  return {
    label: "England & Wales free advice guide (PDF)",
    href: GUIDE_ATTRIBUTION.englandWalesPdf,
  };
}
