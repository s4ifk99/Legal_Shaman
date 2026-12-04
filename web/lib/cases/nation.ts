/**
 * Which UK nation is the user in, and which nations does a service cover?
 *
 * One small, client-safe module (no server-only imports) so the chat flow,
 * the API routes and the results UI all agree.
 *
 * ── Nation of the user ────────────────────────────────────────────────────
 * Stored on the case as `profileAnswers.nation` (+ `nationSource`), exposed as
 * `CaseRecord.nation`. Resolved, in order of trust:
 *   1. explicit  — the user told us (the one-time "England / Wales / Scotland /
 *                  Northern Ireland?" question, or the Matching help picker)
 *   2. postcode  — a postcode in the location they gave (CF10 → Wales)
 *   3. location  — a place name in the location they gave ("Glasgow")
 *   4. story     — a postcode or unambiguous place name in what they wrote
 * If nothing matches (or the story names places in more than one nation) the
 * nation stays `null` and the flow asks once.
 *
 * ── Nation coverage of a resource ─────────────────────────────────────────
 * Every service / resource carries an optional `nations: NationCoverage`:
 * the nations whose residents it can actually help.
 *   - omitted      → falls back to the legacy name/URL rules in
 *                    `coherence/serviceCoverage` and, if none match, UK-wide
 *                    (DEFAULT_NATION_COVERAGE). Never hidden by accident.
 *   - ['england']  → England only (Shelter England, Housing Ombudsman)
 *   - EW / GB / ALL_NATIONS shortcuts below.
 * Gate with `filterByNation(items, nation)`; order with `orderForNation`.
 */
import type { UkNation } from "@/lib/coherence/types";
import {
  coverageForService,
  nationForPostcode,
  resolveUserLocation,
} from "@/lib/coherence/serviceCoverage";

export type Nation = UkNation;

export const NATIONS: readonly Nation[] = ["england", "wales", "scotland", "northern_ireland"];

export const NATION_NAMES: Record<Nation, string> = {
  england: "England",
  wales: "Wales",
  scotland: "Scotland",
  northern_ireland: "Northern Ireland",
};

/** Nations a resource can help. Order is not significant. */
export type NationCoverage = readonly Nation[];

export const ALL_NATIONS: NationCoverage = ["england", "wales", "scotland", "northern_ireland"];
export const ENGLAND_WALES: NationCoverage = ["england", "wales"];
export const GREAT_BRITAIN: NationCoverage = ["england", "wales", "scotland"];
/** Used when a resource says nothing and no known rule applies. */
export const DEFAULT_NATION_COVERAGE: NationCoverage = ALL_NATIONS;

/** Anything that can carry a coverage field. */
export type NationTagged = {
  nations?: NationCoverage;
  id?: string;
  name?: string;
  title?: string;
  url?: string;
};

export type NationSource = "explicit" | "postcode" | "location" | "story";

export type ResolvedNation = {
  nation: Nation | null;
  source: NationSource | null;
  /** True when the story named places in more than one nation. */
  conflict?: boolean;
};

// ── Normalising ───────────────────────────────────────────────────────────

export function normalizeNation(value: unknown): Nation | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (v === "england" || v === "wales" || v === "scotland") return v;
  if (v === "northern_ireland" || v === "ni" || v === "n_ireland") return "northern_ireland";
  return null;
}

/** Read the nation off stored answers (new `nation`, legacy `ukNation`). */
export function nationFromAnswers(
  answers: { nation?: unknown; ukNation?: unknown } | null | undefined,
): Nation | null {
  if (!answers) return null;
  return normalizeNation(answers.nation) ?? normalizeNation(answers.ukNation);
}

/** Parse the answer to "which nation are you in?". Also accepts a postcode or town. */
export function parseNationAnswer(text: string): Nation | null {
  const t = (text || "").trim();
  if (!t) return null;
  const t1 = t.toLowerCase();
  if (/\b(northern ireland|n\.? ?ireland|ulster)\b|^ni$/.test(t1)) return "northern_ireland";
  if (/\b(scotland|scottish)\b/.test(t1)) return "scotland";
  if (/\b(wales|welsh|cymru)\b/.test(t1)) return "wales";
  if (/\b(england|english)\b/.test(t1)) return "england";
  if (/\b(not sure|unsure|skip|don'?t know)\b/.test(t1)) return null;
  return resolveNation({ location: t }).nation;
}

// ── Postcode / place inference ────────────────────────────────────────────

const FULL_POSTCODE = /\b([A-Z]{1,2})(\d{1,2})[A-Z]?\s*\d[A-Z]{2}\b/i;
const OUTWARD_ONLY = /^\s*([A-Z]{1,2})(\d{1,2})[A-Z]?\s*$/i;

/** Nation for a postcode ("CF10 1EP") or a bare outward code ("CF10"). Null if none. */
export function nationFromPostcode(text: string): Nation | null {
  const m = (text || "").match(FULL_POSTCODE) || (text || "").match(OUTWARD_ONLY);
  if (!m) return null;
  return nationForPostcode(m[1].toUpperCase(), Number(m[2]));
}

// Story place names: deliberately narrower than the Matching help location
// field. Anything that is also a common word or exists in several nations
// (reading, bath, newport, bangor, perth, barry, hull, borders…) is left out,
// and "NI" is left out because it usually means National Insurance.
const STORY_NI =
  /\b(northern ireland|belfast|londonderry|lisburn|newry|ballymena|enniskillen|craigavon|stormont|ulster|nidirect|county (?:antrim|armagh|down|fermanagh|tyrone)|co\.? (?:antrim|armagh|tyrone|fermanagh))\b|\bderry\b/i;
const STORY_SCOTLAND =
  /\b(scotland|scottish|glasgow|edinburgh|aberdeen|aberdeenshire|dundee|inverness|stirling|paisley|kilmarnock|falkirk|livingston|dunfermline|kirkcaldy|dumfries|east kilbride|cumbernauld|greenock|motherwell|lanarkshire|ayrshire|renfrewshire|perth and kinross|fife|lothian|orkney|shetland|sheriff court|msp|mygov\.scot|citizens advice scotland)\b/i;
const STORY_WALES =
  /\b(wales|welsh|cymru|senedd|cardiff|swansea|wrexham|aberystwyth|carmarthen|llanelli|merthyr tydfil|pontypridd|bridgend|caerphilly|port talbot|rhyl|llandudno|anglesey|gwynedd|powys|pembrokeshire|ceredigion|conwy|denbighshire|flintshire|monmouthshire|rhondda|cwmbran|rent smart wales)\b/i;
const STORY_ENGLAND =
  /\b(england|london|manchester|birmingham|leeds|liverpool|sheffield|bristol|newcastle|nottingham|leicester|coventry|bradford|southampton|portsmouth|plymouth|brighton|oxford|cambridge|norwich|ipswich|exeter|york|preston|blackpool|bolton|stockport|sunderland|middlesbrough|luton|milton keynes|northampton|peterborough|swindon|gloucester|cheltenham|worcester|shrewsbury|lancaster|carlisle|durham|canterbury|maidstone|tunbridge wells|chelmsford|colchester|watford|slough|guildford|crawley|bournemouth|salisbury|winchester|kent|surrey|essex|sussex|hampshire|devon|cornwall|dorset|somerset|wiltshire|norfolk|suffolk|yorkshire|lancashire|cheshire|cumbria|derbyshire|nottinghamshire|lincolnshire|oxfordshire|cambridgeshire|warwickshire|gloucestershire|shropshire|staffordshire|northumberland|berkshire|buckinghamshire|hertfordshire|bedfordshire|merseyside|west midlands)\b/i;

function placesInText(text: string): Nation[] {
  const found: Nation[] = [];
  if (STORY_NI.test(text)) found.push("northern_ireland");
  if (STORY_SCOTLAND.test(text)) found.push("scotland");
  if (STORY_WALES.test(text)) found.push("wales");
  if (STORY_ENGLAND.test(text)) found.push("england");
  return found;
}

/** "I live in …" / "I'm based in …" — the strongest place signal in free text. */
const SELF_PLACE =
  /\b(?:i|we)(?:\s+(?:currently|now|still))?\s*(?:'m|am|live|lives|reside|work|are|'re|am living|are living)\s+(?:currently\s+)?(?:in|at|near|around|outside)\s+([^.,;!?\n]{2,48})/i;

/**
 * Infer the nation from free text (the user's story). Returns null when there
 * is no signal, or when places from several nations appear and none is the
 * place the user says they live in.
 */
export function inferNationFromText(text: string): ResolvedNation {
  const t = (text || "").trim();
  if (!t) return { nation: null, source: null };

  const pc = nationFromPostcode(t.match(FULL_POSTCODE)?.[0] || "");
  if (pc) return { nation: pc, source: "postcode" };

  const self = t.match(SELF_PLACE)?.[1];
  if (self) {
    const mine = placesInText(self);
    if (mine.length === 1) return { nation: mine[0], source: "story" };
  }

  const all = placesInText(t);
  if (all.length === 1) return { nation: all[0], source: "story" };
  if (all.length > 1) return { nation: null, source: null, conflict: true };
  return { nation: null, source: null };
}

/**
 * Work out the user's nation. `explicit` (user-chosen) beats a postcode, which
 * beats a place name, which beats the story.
 */
export function resolveNation(input: {
  explicit?: unknown;
  location?: string | null;
  story?: string | null;
}): ResolvedNation {
  const explicit = normalizeNation(input.explicit);
  if (explicit) return { nation: explicit, source: "explicit" };

  const loc = (input.location || "").trim();
  if (loc) {
    const viaPostcode = nationFromPostcode(loc);
    if (viaPostcode) return { nation: viaPostcode, source: "postcode" };
    const viaPlace = resolveUserLocation(loc).nation ?? inferNationFromText(loc).nation;
    if (viaPlace) return { nation: viaPlace, source: "location" };
  }

  return inferNationFromText(input.story || "");
}

/** The case-answer fields that hold the user's nation. */
export type NationAnswerPatch = {
  nation?: Nation;
  nationSource?: NationSource;
  /** @deprecated mirror of `nation` for older code and saved cases */
  ukNation?: Nation | "unknown";
};

/**
 * Work out what to store for the user's nation, given the answers so far.
 * A nation the user gave explicitly (or a legacy `ukNation` we can't date) is
 * never overridden; otherwise the postcode / place in their location, then
 * the story, decide. Returns `{}` when nothing is known yet.
 */
export function deriveNationAnswers(
  answers: {
    nation?: unknown;
    nationSource?: unknown;
    ukNation?: unknown;
    solicitorLocation?: string | null;
  },
  story?: string | null,
): NationAnswerPatch {
  const existing = nationFromAnswers(answers);
  const existingSource = answers.nationSource as NationSource | undefined;
  const locked = existing && (!existingSource || existingSource === "explicit");
  const resolved = resolveNation({
    explicit: locked ? existing : null,
    location: answers.solicitorLocation,
    story,
  });
  const nation = resolved.nation ?? existing;
  if (!nation) return {};
  return {
    nation,
    nationSource: resolved.nation ? (resolved.source ?? "story") : existingSource,
    ukNation: nation,
  };
}

// ── Coverage of a resource ────────────────────────────────────────────────

/** The nations a resource covers: explicit field → legacy rules → UK-wide. */
export function coverageOf(item: NationTagged): NationCoverage {
  if (item.nations && item.nations.length) return item.nations;
  const rule = coverageForService({
    id: item.id || "",
    title: item.name || item.title || "",
    url: item.url,
  });
  return rule.nations && rule.nations.length ? rule.nations : DEFAULT_NATION_COVERAGE;
}

/** True when the resource's coverage was stated (field) or recognised (legacy rule), not defaulted. */
export function hasKnownCoverage(item: NationTagged): boolean {
  if (item.nations && item.nations.length) return true;
  const rule = coverageForService({
    id: item.id || "",
    title: item.name || item.title || "",
    url: item.url,
  });
  return Boolean(rule.nations && rule.nations.length);
}

/** Does the resource help someone in `nation`? Unknown nation → keep it. */
export function coversNation(item: NationTagged, nation: Nation | null | undefined): boolean {
  if (!nation) return true;
  return coverageOf(item).includes(nation);
}

/**
 * Keep the resources that cover `nation`.
 * `strict` also drops resources whose coverage we only guessed (the UK-wide default) — use it for
 * untagged feeds (search index, Exa) when the user is in Scotland or Northern Ireland, where an
 * England & Wales GOV.UK page would otherwise slip through.
 */
export function filterByNation<T extends NationTagged>(
  items: readonly T[],
  nation: Nation | null | undefined,
  opts: { strict?: boolean } = {},
): T[] {
  if (!nation) return [...items];
  return items.filter((i) => coversNation(i, nation) && (!opts.strict || hasKnownCoverage(i)));
}

/**
 * Put resources built for the user's nation first (e.g. Welsh organisations
 * for Wales). Stable. England keeps the existing order.
 */
export function orderForNation<T extends NationTagged>(items: readonly T[], nation: Nation | null | undefined): T[] {
  if (!nation || nation === "england") return [...items];
  const rank = (i: T) => {
    const c = coverageOf(i);
    return c.length === 1 && c[0] === nation ? 0 : 1;
  };
  return items
    .map((item, index) => ({ item, index, r: rank(item) }))
    .sort((a, b) => a.r - b.r || a.index - b.index)
    .map((x) => x.item);
}

/** Nations a directory is built for. Solicitor and legal aid directories are England & Wales. */
export const DIRECTORY_COVERAGE: NationCoverage = ENGLAND_WALES;

export function directoriesCoverNation(nation: Nation | null | undefined): boolean {
  return !nation || DIRECTORY_COVERAGE.includes(nation);
}

// ── Notices for nations we do not cover ───────────────────────────────────

export type NationNoticeLink = { id: string; name: string; blurb: string; url: string; nations: NationCoverage };

export type NationNotice = {
  nation: Nation;
  heading: string;
  body: string;
  links: NationNoticeLink[];
};

const SCOTLAND_LINKS: NationNoticeLink[] = [
  { id: "notice-slab", name: "Scottish Legal Aid Board", blurb: "Runs legal aid in Scotland and lists solicitors who do legal aid work.", url: "https://www.slab.org.uk/", nations: ["scotland"] },
  { id: "notice-mygov-legal-aid", name: "mygov.scot — legal aid", blurb: "The Scottish Government's guide to who can get legal aid and how to apply.", url: "https://www.mygov.scot/legal-aid", nations: ["scotland"] },
  { id: "notice-lawscot", name: "Law Society of Scotland — find a solicitor", blurb: "Search for a solicitor regulated in Scotland.", url: "https://www.lawscot.org.uk/find-a-solicitor/", nations: ["scotland"] },
  { id: "notice-cas", name: "Citizens Advice Scotland", blurb: "Free advice from your local Scottish bureau.", url: "https://www.cas.org.uk/", nations: ["scotland"] },
  { id: "notice-shelter-scotland", name: "Shelter Scotland", blurb: "Free housing and homelessness advice in Scotland.", url: "https://scotland.shelter.org.uk/", nations: ["scotland"] },
  { id: "notice-scottish-mediation", name: "Scottish Mediation", blurb: "Find a mediator in Scotland.", url: "https://www.scottishmediation.org.uk/", nations: ["scotland"] },
];

const NI_LINKS: NationNoticeLink[] = [
  { id: "notice-nidirect-legal-aid", name: "nidirect — legal aid", blurb: "Official guide to legal aid in Northern Ireland.", url: "https://www.nidirect.gov.uk/articles/legal-aid-information", nations: ["northern_ireland"] },
  { id: "notice-lawsoc-ni", name: "Law Society of Northern Ireland", blurb: "Find a solicitor regulated in Northern Ireland.", url: "https://lawsoc-ni.org/", nations: ["northern_ireland"] },
  { id: "notice-law-centre-ni", name: "Law Centre NI", blurb: "Free legal advice on social welfare law, including benefits, employment and housing.", url: "https://www.lawcentreni.org/", nations: ["northern_ireland"] },
  { id: "notice-advice-ni", name: "Advice NI", blurb: "Independent advice network across Northern Ireland.", url: "https://www.adviceni.net/", nations: ["northern_ireland"] },
  { id: "notice-housing-rights", name: "Housing Rights", blurb: "Free housing advice in Northern Ireland.", url: "https://www.housingrights.org.uk/housing-advice", nations: ["northern_ireland"] },
  { id: "notice-lra", name: "Labour Relations Agency", blurb: "Free workplace advice and conciliation (NI's equivalent of Acas).", url: "https://www.lra.org.uk/", nations: ["northern_ireland"] },
  { id: "notice-nidirect", name: "nidirect", blurb: "Official Northern Ireland government services and advice.", url: "https://www.nidirect.gov.uk/", nations: ["northern_ireland"] },
];

export function nationNoticeLinks(nation: Nation): NationNoticeLink[] {
  if (nation === "scotland") return SCOTLAND_LINKS;
  if (nation === "northern_ireland") return NI_LINKS;
  return [];
}

/** Plain-language notice for Scotland / Northern Ireland; null for England and Wales. */
export function nationNotice(nation: Nation | null | undefined): NationNotice | null {
  if (nation === "scotland") {
    return {
      nation,
      heading: "Our solicitor and legal aid directories cover England & Wales",
      body:
        "You're in Scotland, which has its own legal system, courts and legal aid. Our solicitor and legal aid directories only list firms in England and Wales, so we haven't searched them for you. These Scottish services can help instead.",
      links: SCOTLAND_LINKS,
    };
  }
  if (nation === "northern_ireland") {
    return {
      nation,
      heading: "We don't cover Northern Ireland yet",
      body:
        "Northern Ireland has its own legal system and legal aid, and our guidance and directories don't cover it yet. These Northern Ireland services can help instead.",
      links: NI_LINKS,
    };
  }
  return null;
}

/** One-line chat version of the notice, with links, for the explain step. */
export function nationNoticeMessages(nation: Nation | null | undefined): string[] {
  const n = nationNotice(nation);
  if (!n) return [];
  return [
    `${n.heading}. ${n.body}`,
    n.links.map((l) => `[${l.name}](${l.url}) — ${l.blurb}`).join("\n"),
    "This is general information, not legal advice.",
  ];
}

export const WALES_NOTE =
  "You're in Wales. Most civil law is the same as in England, but housing, education and health and social care rules are devolved, so check Welsh sources (Shelter Cymru, Citizens Advice Cymru, law.gov.wales) where they differ.";
