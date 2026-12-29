# Language support audit (Ask the Shaman, embed, guides)

Date: 29 December 2026. Scope: `web/` product surfaces used in the Dorset unpaid carers demo.

## Findings

| Surface | UI locale | Reply / content language | Notes |
| --- | --- | --- | --- |
| Site shell (`app/layout.tsx`) | `lang="en"`, Open Graph `en_GB` | English copy | No `next-intl` / i18n routing |
| Ask the Shaman (advocate turn) | English chrome | Mirrors the user's message language via system prompt | `/api/cases/turn` `ADVOCATE_SYSTEM` (requires sign-in + consent in V3 UI) |
| Ask the Shaman (legacy explain / write loop) | English chrome | Mirrors the user's question language via `WRITE_SYSTEM` | `/api/cases/explain` → `web/lib/wiki/signpost-loop/write.ts` (production path when `NEXT_PUBLIC_V3_ADVOCATE` is off) |
| Wiki / grounded synthesis | English chrome | Mirrors the user's question language | `web/lib/llm/grounded-synthesis.ts` |
| Matching Help / Coherence classification | English | English | Classification regexes are English |
| Signpost embed (`/embed/signpost`) | English | English labels | Static JSON |
| Carers embed (`/embed/signpost/carers`) | English UI | Free Q&A box replies in the user's language via `/api/carers/ask` when an LLM key is configured | Static category labels stay English; Dorset / BCP routing is location-based |
| Wiki / who helps guides | English corpus | English | ~22k indexed pages; no translated corpus |
| Carers hub drafts (`/carers`) | English drafts | English | Preview gated; "any language" note points to embed Q&A / signed-in Ask the Shaman |
| Dictation / Whisper | Forced `en` / `en-GB` | N/A | `app/api/transcribe/route.ts`, speech hooks |
| Lawyer directory “language” | N/A | Filters solicitors by spoken languages | Not product UI translation |

Nation handling (England / Wales / Scotland / Northern Ireland) is jurisdiction routing, not language.

## What ships now

1. **Both advisor paths** used by Ask the Shaman instruct the model to reply in the user's language: advocate `/api/cases/turn` and legacy explain write loop. Wiki grounded synthesis prompts do the same.
2. **`groundChecklist`** no longer drops non-English checklist steps solely because they fail English-token overlap against an English corpus (`hasNonLatinScript` / `looksNonEnglishLatin` bypass).
3. **"Write in any language" UI note** shows on Ask the Shaman once the composer is unlocked (signed in + consent). Before that, the note says replies mirror language after sign-in. The carers embed shows the note on the free Q&A box only.
4. **Carers embed Q&A** (`POST /api/carers/ask`): no account required; IP rate limits reused from `quota-rate-limit`; free doors only; no Case Manager / Stripe / firm-lead paths. Returns `503 llm_not_configured` if no model key is set.
5. **No machine translation** of the guide corpus. Drafts remain English.

## Account note for carers Q&A

Ask the Shaman's main chat still requires an account (and privacy consent) in the V3 UI. The carers embed Q&A deliberately does **not**: councils need a guest path. Abuse protection is IP rate limiting (12/min and 40/day per IP) plus existing input/reply safety checks. If product later requires an account for all LLM answers, keep this embed endpoint free and document the exception for partner embeds.

## Options for later (not built)

1. Message catalogues (`next-intl`) for chrome only (hub, embed labels) in Welsh and a small set of community languages.
2. Human or specialist translation of high traffic carers guides; keep sources and phone numbers canonical.
3. Optional `lang` query on the carers embed for UI strings only (still no paid upsells).
4. Whisper / dictation: stop hardcoding `en` once reply-in-user-language is evaluated in production.
5. Welsh language court / GOV.Cymru deep links where guides already mention Wales.

## Tests

- `npm run test:advisor` covers advocate language prompt presence and checklist multilingual grounding.
- `npm run test:carers` covers Dorset / BCP district routing, embed public links, link checks, and filing.
