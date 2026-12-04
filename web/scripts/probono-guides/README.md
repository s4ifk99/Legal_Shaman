# Pro Bono Week guides → structured dataset

Source guides (Attorney General's Pro Bono Committee / Pro Bono Week, hub: https://probonocommittee.uk/guide):

- England & Wales, November 2025 (`england_wales_2025`)
- Wales, November 2024 (`wales_2024`)
- Scotland, November 2024 (`scotland_2024`)

## Outputs (committed)

- `data/pro-bono-guide-resources.json`: every distinct resource (424). Fields: name, url, phone, blurb,
  topics, nations, tier (A/B/C), national, free, proBono, audience, eligibility, categories (directory slugs),
  sources (guide + pages), urlStatus, existing (already on the site before this import), flags. `meta.skipped`
  lists rows that were dropped and why.
- `data/pro-bono-guide-services.json`: the slim results subset (free, public, not already in results), which
  is bundled with the client via `lib/cases/pro-bono-guide-knowledge.ts`.

## How it was built (4 Dec 2026)

The PDFs were converted to text and parsed into rows (see the 4 Dec site audit, `pdf-coverage-before.csv`:
506 rows, of which 382 were missing from the site). Then:

1. `linkcheck2.py` re-checked every URL the audit didn't mark live (www, homepage and deep-link variants);
   results are in `recheck.json`.
2. `build.py` fixed parse errors (names and URLs by row), merged duplicates across the three guides, tagged
   topics, nations and tiers, extracted blurbs from the guide text, and skipped unreachable rows that had no phone.
3. `blurbs.json` holds hand-written descriptions where the guide gave none.
4. `finalize.py` writes the dataset, including the category slugs. `make_slim.py` writes the results subset.

`build.py` reads the audit's parsed rows and guide text from the box, so it isn't runnable from this repo
as-is. To change a resource, edit `data/pro-bono-guide-resources.json` directly, then run `make_slim.py`
against it.

## Coverage check

`dump-surfaces.ts` dumps what /signposting, the category pages and the results now show, in the audit's
inventory format. `match_after.py` is the audit's matcher, pointed at that dump.

Before: 94 both, 20 results only, 10 free only, 382 missing (506 rows).
After: 492 both, 1 results only, 9 free only, 4 missing. The remaining gaps are intentional: paid,
organisation-only or provider-only services, and dead entries with no phone.

## Tests

`npx tsx --test lib/probono/__tests__/guide-dataset.test.ts` (or `npm run test:probono-guides`).
