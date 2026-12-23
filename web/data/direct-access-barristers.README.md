# Direct Access (Public Access) barristers

Versioned snapshot used by `/direct-access-barristers`, Matching Help, and Ask the Shaman.

## Source

- Bar Standards Board Barristers' Register (Direct Access members), 14 Oct 2026
- Live chambers website verification, 23 Dec 2026 (website + clerks'/public-access email, or contact form + phone for Monckton Chambers)

## File

`direct-access-barristers.json` holds:

- `chambers[]`: verified chambers contact details
- `barristers[]`: individual Direct Access barristers with BSB areas of practice
- `areasOfPractice[]`: the 28 standardised BSB tags

## Architecture

JSON snapshot (same pattern as `legal-aid-listings.json`), not the accounts DB. Matching is in-memory over ~4k rows (fast enough without Typesense for this corpus). Re-import by regenerating the JSON from a seed export; do not hand-edit individual rows at scale.

## Pairing rule

Direct Access is paid help. Always surface free advice doors alongside these matches.
