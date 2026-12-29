# Language support audit (Ask the Shaman, embed, guides)

Date: 29 December 2026. Scope: `web/` product surfaces used in the Dorset unpaid carers demo.

## Findings

| Surface | UI locale | Reply / content language | Notes |
| --- | --- | --- | --- |
| Site shell (`app/layout.tsx`) | `lang="en"`, Open Graph `en_GB` | English copy | No `next-intl` / i18n routing |
| Ask the Shaman (advocate turn) | English chrome | **Now mirrors the user's message language** via system prompt | `/api/cases/turn` `ADVOCATE_SYSTEM` |
| Ask the Shaman (legacy / wiki synthesis) | English | Prompted for plain English | `grounded-synthesis.ts`, wiki answer routes |
| Matching Help / Coherence | English | English | Classification regexes are English |
| Signpost embed (`/embed/signpost`) | English | English labels | Static JSON |
| Carers embed (`/embed/signpost/carers`) | English UI; on page note that users can write to Ask the Shaman in any language | Free help labels stay English | Dorset / BCP routing unchanged |
| Wiki / who helps guides | English corpus | English | ~22k indexed pages; no translated corpus |
| Carers hub drafts (`/carers`) | English drafts | English | Preview gated; publish later via existing promote |
| Dictation / Whisper | Forced `en` / `en-GB` | N/A | `app/api/transcribe/route.ts`, speech hooks |
| Lawyer directory “language” | N/A | Filters solicitors by spoken languages | Not product UI translation |

There was previously **no** language detection, locale routing, or translation pipeline. Nation handling (England / Wales / Scotland / Northern Ireland) is jurisdiction routing, not language.

## Lightest fix shipped

1. **Advisor system prompt** (`web/app/api/cases/turn/route.ts`): instruct the model to detect the user's latest message language and reply in that language for `reply`, checklist, quick replies, and related user facing fields. Keep UK service names, phone numbers, form codes and statute names unchanged.
2. **On page note** on Ask the Shaman (`third-eye-shell.tsx`) and the carers embed / hub: you can write in any language; service names and numbers stay as listed.
3. **No machine translation** of the guide corpus in this change. Drafts remain English.

## Options for later (not built)

1. Message catalogues (`next-intl`) for chrome only (hub, embed labels) in Welsh and a small set of community languages.
2. Human or specialist translation of high traffic carers guides; keep sources and phone numbers canonical.
3. Optional `lang` query on the carers embed for UI strings only (still no paid upsells).
4. Whisper / dictation: stop hardcoding `en` once reply-in-user-language is evaluated in production.
5. Welsh language court / GOV.Cymru deep links where guides already mention Wales.

## Tests

- `npm run test:advisor` covers advocate schema and routing (not full multilingual LLM eval).
- Carers region detection unit tests cover Dorset / BCP routing independent of language.
