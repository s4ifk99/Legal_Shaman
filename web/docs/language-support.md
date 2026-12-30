# Language support audit (Ask the Shaman, embed, guides)

Date: 29 December 2026 (follow-up). Scope: `web/` product surfaces used in the Dorset unpaid carers demo.

## Findings

| Surface | UI locale | Reply / content language | Notes |
| --- | --- | --- | --- |
| Site shell (`app/layout.tsx`) | `lang="en"`, Open Graph `en_GB` | English copy | No `next-intl` / i18n routing |
| Ask the Shaman (advocate turn) | English chrome | Mirrors the user's message language via system prompt | `/api/cases/turn` `ADVOCATE_SYSTEM` (independent of `NEXT_PUBLIC_V3_ADVOCATE`) |
| Ask the Shaman (wiki grounded synthesis) | English chrome | Same language instruction in system prompts | `lib/llm/grounded-synthesis.ts` |
| Ask the Shaman (signpost-loop write) | English chrome | Same language instruction | `lib/wiki/signpost-loop/write.ts` |
| Ask the Shaman (overview / coherence answer) | English chrome | Same language instruction | `lib/coherence/overviewAnswer.ts` |
| Checklist grounding | N/A | Non-English / non-ASCII steps are **not** dropped by Latin-token overlap | `groundChecklist()` in `advisor-rules.ts` |
| Matching Help / Coherence classifiers | English | English | Classification regexes are English |
| Signpost embed (`/embed/signpost`) | English | English labels | Static JSON |
| Carers embed (`/embed/signpost/carers`) | English UI | Free Q&A box replies in the user's language when `LLM_API_KEY` is configured; otherwise signposts to Carers UK / Ask the Shaman | `/api/carers/ask`; "any language" note only when the box is live |
| Wiki / who helps guides | English corpus | English | No translated corpus |
| Carers hub drafts (`/carers`) | English drafts | English | Preview gated |
| Dictation / Whisper | Forced `en` / `en-GB` | N/A | Not changed in this follow-up |
| Lawyer directory “language” | N/A | Filters solicitors by spoken languages | Not product UI translation |

Nation handling (England / Wales / Scotland / Northern Ireland) is jurisdiction routing, not language.

## Fixes in this follow-up

1. Language instruction on **every live advisor reply path** listed above (not only the advocate turn).
2. `groundChecklist()` skips Latin-token grounding when the step is non-English / non-ASCII, so Polish and Arabic steps are kept.
3. Carers embed free question box (`POST /api/carers/ask`): no account, IP rate limited, no paid upsells; replies in the user's language when a model key is present.
4. On-page "any language" note on the carers embed only when the question box is available. Hub / guide CTAs that link to Ask the Shaman keep the note because those advisor paths now carry the language instruction.

## Not verified end-to-end in this environment

`LLM_API_KEY` (and other model keys) are **not** set in `.env.local` on this agent VM. A live non-English model reply was **not** run here. Do not treat screenshots of multilingual replies as evidence from this run.

## Options for later (not built)

1. Message catalogues (`next-intl`) for chrome only (hub, embed labels) in Welsh and a small set of community languages.
2. Human or specialist translation of high traffic carers guides; keep sources and phone numbers canonical.
3. Optional `lang` query on the carers embed for UI strings only (still no paid upsells).
4. Whisper / dictation: stop hardcoding `en` once reply-in-user-language is evaluated in production.
5. Welsh language court / GOV.Cymru deep links where guides already mention Wales.

## Tests

- `npm run test:advisor` includes `advisor-language.test.ts` (prompt strings on turn + other reply paths).
- `npm run test:carers` covers Dorset / BCP routing, embed public-link guard (no `/carers?preview=` while unpublished), filing, groundChecklist non-English keep, and live URL link checks (fail on HTTP 404).
