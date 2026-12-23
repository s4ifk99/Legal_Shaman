import type { MatterType, ServiceCard, SessionState } from './types'
import { maximiseLocalCoherence, wikiHitsToCandidates } from './coherence'
import { matchDirectories, matchProbono, type DirectoryHit, type ProbonoHit } from './directories'
import type { LegalFrame } from './frames'
import { proposeLegalFrames } from './frames'
import type { KnowledgeHit } from './knowledgeTypes'
import { matchLegalAid, type LegalAidHit } from './legalAid'
import { matchAuthorityHelp, type AuthorityHelpHit } from './matchAuthorityHelp'
import { matchFreeServices, type FreeServiceHit } from './matchFreeServices'
import { matchSignposting, type SignpostHit } from './signposting'
import { matchSraFirms, sraStatus, type SraFirmHit, type SraSearchMeta } from './sraLive'
import {
  activeDomains,
  matchWikiForFrames,
  wikiInfo,
  wikiInfoForSession,
  type WikiHit,
} from './wiki'
import { matchV1Wiki, v1WikiInfo, type V1WikiHit } from './v1Wiki'
import { applyFrameRoutingToSession } from './issueRouting'
import { freezeIssueGraph } from './freezeIssueGraph'
import { classifyHelpDoorKind, rankPeopleFirst, type HelpDoor } from './peopleFirst'
import type { OrganicPartnerHit } from '@/lib/organic-partners/match'
import type { DirectAccessHit } from '@/lib/direct-access/types'

export type { KnowledgeHit, WikiHit }
export { matchImmigrationWiki, sourcesByFrame, wikiHitsToBriefSources, wikiHitsToSignposts } from './wiki'
export type { DirectoryHit, LegalAidHit, ProbonoHit, SignpostHit, SraFirmHit, V1WikiHit, AuthorityHelpHit, FreeServiceHit }
export type { OrganicPartnerHit }
export type { DirectAccessHit }

export interface HelpPack {
  phase2Wiki: KnowledgeHit[]
  v1Wiki: V1WikiHit[]
  signposts: SignpostHit[]
  /** Dialable charities / helplines from freeServicesIndex (offline, incl. Exa fill) */
  freeServices: FreeServiceHit[]
  /** Offline authority index — official / trusted free resources */
  authorityOfficial: AuthorityHelpHit[]
  /** Offline firm commentary pages (signposting, not SRA cards) */
  authorityFirms: AuthorityHelpHit[]
  legalAid: LegalAidHit[]
  sraFirms: SraFirmHit[]
  /** Active organic referral partners matched on practice area + location. */
  organicPartners?: OrganicPartnerHit[]
  /** Verified Direct Access (Public Access) barristers matched on BSB area + location. */
  directAccessBarristers?: DirectAccessHit[]
  probono: ProbonoHit[]
  directories: DirectoryHit[]
  /** People / services first; SRA firms last. */
  peopleFirstDoors?: HelpDoor[]
  meta: {
    phase2?: { name: string; articleCount: number; pageCount?: number; pattern?: string }
    v1?: Awaited<ReturnType<typeof v1WikiInfo>>
    sra?: SraSearchMeta
  }
}

const FALLBACK: ServiceCard[] = [
  {
    id: 'find-adviser',
    title: 'Find an immigration adviser',
    type: 'solicitor / adviser',
    blurb: 'GOV.UK directory of regulated immigration advisers.',
    matterTypes: ['immigration'],
  },
  {
    id: 'cab',
    title: 'Citizens Advice',
    type: 'info / clinic',
    blurb: 'Free guidance and local referral pathways.',
    matterTypes: ['immigration', 'housing', 'employment', 'family', 'debt', 'consumer', 'crime', 'other', 'unknown'],
  },
  {
    id: 'sra-find',
    title: 'Find a solicitor (SRA / Law Society)',
    type: 'directory',
    blurb: 'Official directories for regulated solicitors.',
    matterTypes: [
      'other',
      'family',
      'unknown',
      'personal_injury',
      'immigration',
      'housing',
      'employment',
      'debt',
      'consumer',
    ],
  },
]

export function isImmigrationSession(session: SessionState): boolean {
  return (
    session.matterType === 'immigration' ||
    /\bilr\b|visa|home office|deport|asylum/i.test(session.rawInputs.join(' '))
  )
}

export function hasWikiDomainSession(session: SessionState): boolean {
  return activeDomains(session).length > 0
}

/**
 * Phase 2+3: probe wiki → local fit re-rank → retrieve again from ranked frames.
 * Call after each answer so search tracks understanding.
 */
export async function retrieveWithCoherence(
  session: SessionState,
  frames: LegalFrame[] = [],
  limit = 6,
): Promise<{ frames: LegalFrame[]; hits: WikiHit[] }> {
  const proposed =
    frames.length > 0 ? frames : proposeLegalFrames(session, 5)
  const probe = await matchWikiForFrames(session, proposed, Math.max(limit, 8))
  const pass = maximiseLocalCoherence(session, proposed, wikiHitsToCandidates(probe), 3)
  const ranked = pass.frames.length ? pass.frames : proposed.slice(0, 3)
  const hits = await matchWikiForFrames(session, ranked, limit)
  return { frames: ranked, hits }
}

/**
 * Phase 2: wiki-backed match (per frame). Pass frames when available for better packs.
 * Re-ranks via Phase 3 before final retrieve so packs follow local fit.
 */
export async function matchImmigrationKnowledge(
  session: SessionState,
  limit = 6,
  frames: LegalFrame[] = [],
): Promise<KnowledgeHit[]> {
  const { hits } = await retrieveWithCoherence(session, frames, limit)
  return hits.map((h) => ({
    id: h.id,
    title: h.title,
    topic: h.topic,
    description: h.description,
    sourceUrl: h.sourceUrl,
    score: h.score,
  }))
}

/** Alias for multi-domain wiki match. */
export const matchDomainKnowledge = matchImmigrationKnowledge

/**
 * Resolve the routing lens for matching help. Penumbra may suggest a primary
 * area only after citing its research sources; strong employment facts also
 * outrank stray labels such as a user tapping "Criminal" in an earlier turn.
 */
export function matchingSessionForHelp(session: SessionState): SessionState {
  if (session.issueGraphFrozen && session.matterFrame?.primaryIssues?.length) {
    return applyFrameRoutingToSession(session)
  }
  if (session.matterFrame?.primaryIssues?.length) {
    return applyFrameRoutingToSession(session)
  }
  const text = [
    ...session.rawInputs,
    session.whatHappened,
    session.howCaused,
    session.goal,
    session.clientQuestion,
    session.briefUnderstanding,
    ...session.events.flatMap((event) => [event.label, event.rawSpan || '']),
  ].join(' ')
  const employmentSignal =
    /\b(employer|employment|employee|workplace|work schedule|rota|shift|childcare|pregnan|maternity|acas|hr\b|dismiss|redundan)\b/i.test(
      text,
    )
  const activeCrimeSignal =
    /\b(police|arrest(?:ed)?|charged with|prosecut(?:ion|ed)|magistrates?|cps\b|offen[cs]e|driving ban|court hearing)\b/i.test(
      text,
    )
  const contractorDisputeSignal =
    /\b(painter|builder|contractor|scaffold(?:er|ing)?|tradesperson|workmanship|plumber|roofer|renovation)\b/i.test(
      text,
    ) &&
    /\b(contract|damage|repair|work|pay|invoice|subcontract|unsafe|dangerous)\b/i.test(text)
  const matching = session.penumbraResearch?.bundle?.matching

  if (employmentSignal && !activeCrimeSignal) {
    return {
      ...session,
      matterType: 'employment',
      topicId: matching?.matterType === 'employment' ? matching.topicId : 'employment',
      taxonomySlug: matching?.matterType === 'employment' ? matching.taxonomySlug || 'employment' : 'employment',
    }
  }

  if (contractorDisputeSignal && !activeCrimeSignal) {
    return {
      ...session,
      matterType: 'consumer',
      topicId: 'consumer-services',
      taxonomySlug: 'consumer_services',
    }
  }

  if (matching && matching.confidence !== 'low' && matching.matterType !== 'unknown') {
    return {
      ...session,
      matterType: matching.matterType,
      topicId: matching.topicId || session.topicId,
      taxonomySlug: matching.taxonomySlug || session.taxonomySlug,
    }
  }

  return session
}

/**
 * Full help pack: Phase 2 legal wiki + V1 knowledge, signposting, legal aid, pro bono, directories.
 */
export async function buildHelpPack(
  session: SessionState,
  frames: LegalFrame[] = [],
): Promise<HelpPack> {
  const frozen = freezeIssueGraph(session)
  const routed = matchingSessionForHelp(frozen)
  const isImm = isImmigrationSession(routed)
  const useWiki = hasWikiDomainSession(routed) || frames.length > 0
  const authority = matchAuthorityHelp(routed, 10)
  const freeServices = matchFreeServices(routed, 10)

  // Client-safe fetch (sraLive pattern). Do not import server-match here:
  // services.ts is pulled into "use client" graphs via brief / ServicesView.
  const { matchOrganicPartners } = await import('@/lib/organic-partners/client-match')
  const { matchDirectAccessBarristersClient } = await import(
    '@/lib/direct-access/client-match'
  )

  const [
    phase2Wiki,
    v1Wiki,
    signposts,
    legalAid,
    sraMatch,
    organicPartners,
    directAccessBarristers,
    probono,
    directories,
    phase2Info,
    v1Meta,
    sraMeta,
  ] = await Promise.all([
    useWiki ? matchDomainKnowledge(routed, 6, frames) : Promise.resolve([] as KnowledgeHit[]),
    matchV1Wiki(routed, isImm ? 4 : 2),
    matchSignposting(routed, 6),
    isImm || routed.matterType === 'immigration'
      ? matchLegalAid(routed, 5)
      : Promise.resolve([] as LegalAidHit[]),
    matchSraFirms(routed, 5, frames),
    matchOrganicPartners(routed, 5),
    matchDirectAccessBarristersClient(routed, 5),
    matchProbono(routed, 3),
    matchDirectories(routed),
    useWiki ? wikiInfoForSession(routed, frames) : Promise.resolve(null),
    v1WikiInfo(),
    sraStatus(),
  ])

  const peopleFirstDoors = rankPeopleFirst([
    ...freeServices.map((h) => ({
      id: h.id,
      title: h.title,
      kind: classifyHelpDoorKind(h.title, h.type, 'match_free_help'),
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'match_free_help' as const,
    })),
    ...signposts.map((h) => ({
      id: h.id,
      title: h.title,
      kind: classifyHelpDoorKind(h.title, h.type, 'signpost_category'),
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'signpost_category' as const,
    })),
    ...legalAid.map((h) => ({
      id: h.id,
      title: h.title,
      kind: classifyHelpDoorKind(h.title, h.type, 'match_legal_aid'),
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'match_legal_aid' as const,
    })),
    ...organicPartners.map((h) => ({
      id: h.id,
      title: h.title,
      kind: 'partner' as const,
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'match_organic_partner' as const,
    })),
    ...directAccessBarristers.map((h) => ({
      id: h.id,
      title: h.title,
      kind: 'barrister' as const,
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'match_direct_access' as const,
    })),
    ...sraMatch.firms.map((h) => ({
      id: h.id,
      title: h.title,
      kind: 'firm' as const,
      blurb: h.blurb,
      url: h.url,
      phone: h.phone,
      tool: 'search_sra' as const,
    })),
  ])
  const sraFirms = sraMatch.firms
  const sraLaneMeta: SraSearchMeta = {
    ...sraMeta,
    hitsReturned: sraMatch.search.hitsReturned ?? sraFirms.length,
    emptyReason: sraMatch.search.emptyReason,
    error: sraMatch.search.error || sraMeta.error,
    reachable:
      sraMatch.search.emptyReason === 'unavailable' || sraMatch.search.emptyReason === 'http_error'
        ? false
        : sraMeta.reachable,
  }

  return {
    phase2Wiki,
    v1Wiki,
    signposts,
    freeServices,
    authorityOfficial: authority.official,
    authorityFirms: authority.firms,
    legalAid,
    sraFirms,
    organicPartners,
    directAccessBarristers,
    probono,
    directories,
    peopleFirstDoors,
    meta: {
      phase2: phase2Info
        ? {
            name: phase2Info.name,
            articleCount: phase2Info.articleCount,
            pageCount: phase2Info.pageCount,
            pattern: phase2Info.pattern,
          }
        : undefined,
      v1: v1Meta,
      sra: sraLaneMeta,
    },
  }
}

export function matchServices(session: SessionState): ServiceCard[] {
  if (isImmigrationSession(session)) {
    const adviser = FALLBACK.find((f) => f.id === 'find-adviser')
    return adviser
      ? [
          {
            ...adviser,
            id: 'find-an-immigration-adviser',
            blurb: 'Search regulated advisers on GOV.UK. Wiki signposts load on this screen.',
          },
        ]
      : FALLBACK.filter((f) => f.matterTypes.includes('immigration'))
  }

  const matter: MatterType = session.matterType
  const matched = FALLBACK.filter(
    (s) => s.matterTypes.includes(matter) || (matter === 'unknown' && s.id === 'sra-find'),
  )
  if (matched.length === 0) return FALLBACK.filter((s) => s.id === 'cab' || s.id === 'sra-find')
  return matched
}

export async function serviceUrl(id: string): Promise<string | undefined> {
  if (id === 'find-an-immigration-adviser' || id === 'find-adviser') {
    return 'https://www.gov.uk/find-an-immigration-adviser'
  }
  if (id === 'cab') return 'https://www.citizensadvice.org.uk/about-us/contact-us/'
  if (id === 'sra-find') return 'https://solicitors.lawsociety.org.uk/'

  const { default: dirs } = await import('@/data/coherence/v1Directories.json')
  const dir = (
    dirs as { entries: { id: string; url: string }[] }
  ).entries.find((e) => e.id === id)
  if (dir) return dir.url

  const { default: wiki } = await import('@/data/coherence/immigrationWiki.json')
  const page = (wiki as { pages: { id: string; primaryUrl: string; sourceIds: string[] }[] }).pages.find(
    (p) => p.id === id || p.sourceIds?.includes(id),
  )
  return page?.primaryUrl
}

export function matterLabel(m: MatterType): string {
  const map: Record<MatterType, string> = {
    immigration: 'Immigration',
    personal_injury: 'Personal injury',
    housing: 'Housing',
    conveyancing: 'Conveyancing',
    employment: 'Employment',
    family: 'Family',
    debt: 'Debt / money',
    consumer: 'Consumer',
    crime: 'Crime / police',
    other: 'General legal help',
    unknown: 'To be confirmed',
  }
  return map[m]
}

export async function trialDomainInfo() {
  const info = await wikiInfo('immigration')
  return {
    name: info.name,
    articleCount: info.articleCount,
    pageCount: info.pageCount,
    sourceRoot: 'wiki/domains/immigration (from LS R&D/05 Legal Knowledge)',
    compiledAt: info.compiledAt,
    pattern: info.pattern,
  }
}
