/**
 * Merge the Pro Bono Week guide dataset into the /signposting accordions.
 *
 * - A "Start here" section lists the Tier A national doors (incl. Advocate and AdviceUK).
 * - New guide resources are appended to the matching topical section (max 2 sections each),
 *   ordered Tier A → B → C, after the hand-curated entries.
 * - Wales-only and Scotland-only resources go into dedicated Wales / Scotland sections
 *   so nobody in England is pointed at devolved-only services (and vice versa).
 *
 * Existing URLs in data/signposting-resources.json are never modified here.
 */
import {
  allGuideResources,
  compareGuideResources,
  isNationSpecific,
  nationCoverageLabel,
  type GuideResource,
  type GuideResourceTopic,
} from "@/lib/probono/guide-dataset";

export type SignpostResource = {
  name: string;
  phone?: string;
  description: string;
  url?: string;
  links?: Array<{ text: string; url: string }>;
};

export type SignpostSection = { title: string; resources: SignpostResource[] };

export const START_HERE_TITLE = "Start here: free national legal help";

const TOPIC_SECTION: Partial<Record<GuideResourceTopic, string>> = {
  general: "Getting Help",
  pro_bono: "Getting Help",
  legal_aid: "Getting Help",
  veterans: "Getting Help",
  courts: "Courts and Disputes",
  solicitor_complaint: "Courts and Disputes",
  housing: "Home and Housing",
  family: "Family and Relationships",
  children: "Family and Relationships",
  domestic_abuse: "Family and Relationships",
  bereavement: "Wills and Planning Ahead",
  inquest: "Wills and Planning Ahead",
  employment: "Work and Employment",
  health_safety: "Work and Employment",
  business: "Your Business",
  benefits: "Money, Benefits and Debt",
  cost_of_living: "Money, Benefits and Debt",
  debt: "Money, Benefits and Debt",
  tax: "Money, Benefits and Debt",
  consumer: "Consumer Rights",
  data_protection: "Consumer Rights",
  neighbour: "Neighbours and Property",
  planning: "Neighbours and Property",
  environment: "Neighbours and Property",
  immigration: "Immigration and Citizenship",
  health: "Health and Injury",
  clinical_negligence: "Health and Injury",
  mental_health: "Health and Injury",
  social_care: "Health and Injury",
  disability: "Health and Injury",
  older_people: "Health and Injury",
  driving: "Driving and Parking",
  discrimination: "Rights and Discrimination",
  human_rights: "Human Rights and Protest",
  judicial_review: "Human Rights and Protest",
  public_inquiry: "Human Rights and Protest",
  crime: "Crime and Police",
  prisoners: "Crime and Police",
  education: "Education",
};

export const WALES_SECTIONS = {
  housing: "Wales: housing (devolved law)",
  education: "Wales: education (devolved law)",
  health: "Wales: health and social care (devolved law)",
  clinics: "Wales: free advice, law clinics and pro bono",
  ca: "Wales: local Citizens Advice",
  other: "Wales: other support and online resources",
} as const;

export const SCOTLAND_SECTIONS = {
  legalAid: "Scotland: legal aid, public defence and finding a solicitor",
  lawCentres: "Scotland: law centres",
  clinics: "Scotland: university law clinics and pro bono",
  other: "Scotland: money, advice and other support",
} as const;

function sectionsForTopics(topics: GuideResourceTopic[], max = 2): string[] {
  const out: string[] = [];
  // Prefer specific topics over "general" when choosing a home section.
  const ordered = [...topics.filter((t) => t !== "general"), ...topics.filter((t) => t === "general")];
  for (const t of ordered) {
    const s = TOPIC_SECTION[t];
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out.length ? out : ["Getting Help"];
}

function walesSection(r: GuideResource): string {
  const t = new Set(r.topics);
  if (r.name.startsWith("Citizens Advice")) return WALES_SECTIONS.ca;
  if (r.proBono || /Law Clinic|Law Centre|Community Law|Pathway Legal|Qualia|Riverside|Speakeasy|Asylum Justice/i.test(r.name))
    return WALES_SECTIONS.clinics;
  if (t.has("housing")) return WALES_SECTIONS.housing;
  if (t.has("education")) return WALES_SECTIONS.education;
  if (t.has("health") || t.has("social_care") || t.has("mental_health") || t.has("older_people") || t.has("disability"))
    return WALES_SECTIONS.health;
  return WALES_SECTIONS.other;
}

function scotlandSection(r: GuideResource): string {
  if (r.topics.includes("legal_aid") || /Solicitor|Advocates|Legal Complaints|legal advice/i.test(r.name))
    return SCOTLAND_SECTIONS.legalAid;
  if (/Law Centre|Law and Money|Legal Services Agency|JustRight|Clan Childlaw|Rights Centre|Ethnic Minorities Law|Housing Law/i.test(r.name))
    return SCOTLAND_SECTIONS.lawCentres;
  if (r.proBono) return SCOTLAND_SECTIONS.clinics;
  return SCOTLAND_SECTIONS.other;
}

export function toSignpostResource(r: GuideResource): SignpostResource {
  const bits = [r.blurb];
  if (r.eligibility) bits.push(`Who it's for: ${r.eligibility.replace(/\.$/, "")}.`);
  const cov = nationCoverageLabel(r.nations);
  if (cov) bits.push(`Covers: ${cov}.`);
  if (!r.free) bits.push("Paid service.");
  const out: SignpostResource = { name: r.name, description: bits.join(" ") };
  if (r.url) out.url = r.url;
  if (r.phone) out.phone = r.phone;
  return out;
}

function eligibleForFreeListings(r: GuideResource): boolean {
  return Boolean(r.url || r.phone);
}

/**
 * Returns a new section list; input sections are not mutated.
 */
export function mergeGuideResourcesIntoSignposting(
  base: SignpostSection[],
  resources: GuideResource[] = allGuideResources(),
): SignpostSection[] {
  const sections: SignpostSection[] = base.map((s) => ({ title: s.title, resources: [...s.resources] }));
  const byTitle = new Map(sections.map((s) => [s.title, s]));
  const existingUrls = new Set(
    sections.flatMap((s) => s.resources.map((r) => normUrl(r.url))).filter(Boolean) as string[],
  );

  const sorted = [...resources].filter(eligibleForFreeListings).sort(compareGuideResources);

  // 1) Start here: Tier A national doors — always shown, even if also listed further down.
  const startHere: SignpostResource[] = sorted
    .filter((r) => r.national && r.audience === "public" && r.free)
    .map(toSignpostResource);

  const extra = new Map<string, SignpostResource[]>();
  const push = (title: string, res: SignpostResource) => {
    const arr = extra.get(title) ?? [];
    arr.push(res);
    extra.set(title, arr);
  };

  for (const r of sorted) {
    if (r.existing.free) continue; // already curated on /signposting
    const u = normUrl(r.url);
    if (u && existingUrls.has(u)) continue;
    const res = toSignpostResource(r);
    if (isNationSpecific(r, "wales")) {
      push(walesSection(r), res);
      continue;
    }
    if (isNationSpecific(r, "scotland")) {
      push(scotlandSection(r), res);
      continue;
    }
    if (r.national) {
      // Already in "Start here"; also file under its single best topical section.
      push(sectionsForTopics(r.topics, 1)[0], res);
      continue;
    }
    for (const title of sectionsForTopics(r.topics)) push(title, res);
  }

  for (const [title, list] of extra) {
    const target = byTitle.get(title);
    if (target) target.resources.push(...list);
  }

  const walesOut: SignpostSection[] = Object.values(WALES_SECTIONS)
    .map((title) => ({ title, resources: extra.get(title) ?? [] }))
    .filter((s) => s.resources.length > 0);
  const scotlandOut: SignpostSection[] = Object.values(SCOTLAND_SECTIONS)
    .map((title) => ({ title, resources: extra.get(title) ?? [] }))
    .filter((s) => s.resources.length > 0);

  return [{ title: START_HERE_TITLE, resources: startHere }, ...sections, ...walesOut, ...scotlandOut];
}

function normUrl(u?: string): string | null {
  if (!u || !/^https?:/i.test(u)) return null;
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`.toLowerCase();
  } catch {
    return null;
  }
}
