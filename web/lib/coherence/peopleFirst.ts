/** People and services before SRA firms. Signposting only. */
export type HelpToolName =
  | 'match_free_help'
  | 'match_legal_aid'
  | 'signpost_category'
  | 'search_sra'
  | 'match_organic_partner'
  | 'match_direct_access'

export type HelpDoorKind =
  | 'duty'
  | 'law_centre'
  | 'cab'
  | 'regulator'
  | 'specialist'
  | 'partner'
  | 'barrister'
  | 'firm'

export type HelpDoor = {
  id: string
  title: string
  kind: HelpDoorKind
  blurb: string
  url?: string
  phone?: string
  tool: HelpToolName
}

const KIND_ORDER: Record<HelpDoorKind, number> = {
  duty: 0,
  law_centre: 1,
  cab: 2,
  regulator: 3,
  specialist: 4,
  /** Organic referral partners: after free/specialist help, before paid directories. */
  partner: 5,
  /** Direct Access (Public Access) barristers: after partners, before SRA firms. */
  barrister: 6,
  firm: 7,
}

export function classifyHelpDoorKind(title: string, type = '', tool: HelpToolName): HelpDoorKind {
  if (tool === 'match_organic_partner') return 'partner'
  if (tool === 'match_direct_access') return 'barrister'
  if (tool === 'search_sra') return 'firm'
  const hay = `${title} ${type}`.toLowerCase()
  if (/organic referral partner/.test(hay)) return 'partner'
  if (/direct access|public access barrister/.test(hay)) return 'barrister'
  if (/duty solicitor|police station advice|duty scheme/.test(hay)) return 'duty'
  if (/law centre|civil legal advice|\bcla\b/.test(hay)) return 'law_centre'
  if (/financial ombudsman/.test(hay)) return 'duty'
  if (/citizens advice/.test(hay)) return 'cab'
  if (/ombudsman|iopc|police conduct|regulator|\bsra\b|legal ombudsman/.test(hay)) return 'regulator'
  if (tool === 'match_legal_aid') return 'law_centre'
  return 'specialist'
}

/** Law Centre / CAB / duty / regulator, then specialist charities, then firms. */
export function rankPeopleFirst(doors: HelpDoor[]): HelpDoor[] {
  return [...doors].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
}
