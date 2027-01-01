# Notaries Public

Versioned snapshot used by `/notaries-public` and the landing directory card.

## Current status

Awaiting the Faculty Office practising-notaries spreadsheet (England and Wales). Until that import lands, `notaries[]` stays empty and the page signposts official registers only. Do not invent placeholder notary names.

## Official registers (live now)

- Faculty Office Find a Notary (England and Wales): https://www.facultyoffice.org.uk/notaries/find-a-notary/
- Law Society of Scotland Find a Solicitor (advanced search for notaries): https://www.lawscot.org.uk/find-a-solicitor/
- Law Society of Northern Ireland Notaries Public: https://lawsoc-ni.org/about-the-law-society/our-services/notaries-public
- FCDO legalisation / apostille: https://www.gov.uk/get-document-legalised

## File

`notaries-public.json` holds:

- `notaries[]`: individual practising notaries (name, practice, town, postcode, contact, services)
- `services[]`: canonical service ids (see `lib/notaries-public/services.ts`)
- `status`: `awaiting_faculty_office_spreadsheet` or `ready`

## Import path

Drop or regenerate `notaries-public.json` from the Faculty Office export, set `status` to `ready`, and bump `generatedAt`. Search and layout already consume this shape; no page rewrite needed.

## Architecture

JSON snapshot (same pattern as `direct-access-barristers.json`), not the accounts DB. Matching is in-memory. Re-import by regenerating the JSON from a seed export; do not hand-edit individual rows at scale.
