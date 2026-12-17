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
import { normaliseUserStory } from "@/lib/cases/understand-matter";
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
    name: "Shelter",
    blurb:
      "Free housing advice for England — eviction risk, homelessness and serious disrepair. Also see Housing Loss Prevention Advice Service via legal aid for possession hearings.",
    url: "https://england.shelter.org.uk/get_help",
    phone: "0808 800 4444",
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
  ["solicitor_complaint", /\b(complain(t)? about (my|a|the) (solicitor|lawyer)|solicitor (overcharged|ignored|negligen))\b/i],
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
 * Guide doors for a matter: coarse topic from the claim type plus specialist
 * topics detected in the client's story; nation-gated; Tier A nationals first.
 */
export function guideServicesFor(
  kind: DisputeKind | null | undefined,
  nation: UkGuideNation,
  limit = 6,
  story?: string | null,
): FreeServiceLead[] {
  const topic = topicForKind(kind);
  const storyTopics = detectGuideTopics(story).filter((t) => t !== topic);
  const scored = allGuideServices()
    .filter((s) => nationMatches(s, nation))
    .map((s) => {
      let score = 0;
      const kindHit = s.topics.includes(topic);
      const storyHits = storyTopics.filter((t) => s.topics.includes(t)).length;
      if (kindHit) score += 5;
      score += Math.min(storyHits, 2) * 4;
      if (!kindHit && storyHits === 0) {
        // Off-topic: only generic front doors may fill the list.
        if (!s.topics.includes("general")) return { s, score: 0 };
        score += 1;
      } else {
        if (s.topics.includes("general")) score += 1;
      }
      // A specialist for exactly this topic (Shelter Cymru for housing) beats broad hubs.
      if (s.topics.length === 1 && s.topics[0] === topic) score += 3;
      if (s.topics.includes("pro_bono") && topic === "general") score += 2;
      score += TIER_SCORE[s.tier ?? "A"];
      if (s.national) score += 1;
      // Prefer nation-specific over UK-wide when nation known; built only for this nation ranks highest.
      if (nation !== "unknown" && nationMatches(s, nation)) {
        const coverage = guideCoverage(s);
        if (coverage.length === 1) score += 4;
        else if (coverage.length < ALL_NATIONS.length) score += 2;
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const out: FreeServiceLead[] = [];
  const seen = new Set<string>();
  for (const { s } of scored) {
    const key = (s.url || s.id).toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: s.id,
      name: s.name,
      blurb: s.blurb,
      url: s.url,
      phone: s.phone,
      nations: guideCoverage(s),
    });
    if (out.length >= limit) break;
  }
  return out;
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
