# Monthly GOV.UK legal aid provider import

Source: <https://www.gov.uk/government/publications/directory-of-legal-aid-providers>
(Legal Aid Agency "Directory of legal aid providers", a spreadsheet that feeds the official "Find a legal adviser" tool).
The newest `.xlsx` is discovered from the publication page on every run (GOV.UK content API first, HTML scrape as
fallback); there is no hard-coded month.

## What it does

`npm run legal-aid:import` (script: `web/scripts/import-legal-aid-providers.ts`, code: `web/lib/legal-aid/`)

1. Downloads + parses the workbook (own minimal xlsx reader, no new dependency).
   - **Summary** sheet: one row per office with address, postcode, **phone** and a Yes/blank flag per area of law.
   - **Housing Loss Prevention Advice** sheet: offices missing from Summary.
   - **2024 Mediation Outreach** and **2024 Civil PT & O Presence**: outreach / part-time locations
     (stored as `kind = outreach`; phone borrowed from the provider's main office). Exclude with `--no-outreach`.
2. Upserts `legal_aid_providers` (data Postgres) keyed on `slug(name)-slug(postcode)[-outreach-<addr>]`. Idempotent:
   a content hash decides added / updated / unchanged.
3. Providers that disappear from the directory are set `active = false` (+ `inactivated_at`), never deleted.
   They reappear as `reactivated` if GOV.UK lists them again.
4. Geocodes postcodes via postcodes.io (public, keyless), re-using rows that already have coordinates.
5. Reindexes Typesense (`legal_entities`, `entityType = legal_aid_provider`) from the **active** rows and deletes
   index documents that are no longer active (the generic index sync never deleted anything).
6. Logs a summary (`added / updated / reactivated / inactivated / unchanged`, index upserted / deleted) and records
   one row per execution in `legal_aid_import_runs`.

Safety: refuses to run if fewer than 1,500 locations parse, or if >25% of active providers would be inactivated
(`--force` overrides, `--max-inactivate-share` tunes). Only ever uses `DATA_DATABASE_URL` and aborts if it is unset,
so it can never write to the Neon accounts DB.

## Category mapping (fixes the `human-rights` bundling)

`web/data/legal-aid-mapping-rules.json` -> `exact` (checked first, then substring `rules`, then `default`):

| GOV.UK area of law | App category slug | Parent |
|---|---|---|
| Crime, Prison Law | `criminal-defence` | Criminal Defence |
| Family | `family-law` (new) | Family Law (new) |
| Mediation / Family Mediation | `family-mediation` (new) | Family Law (new) |
| Immigration Asylum | `immigration-asylum` (new) | Public & Human Rights |
| Discrimination | `discrimination` (new) | Public & Human Rights |
| Modern Slavery | `modern-slavery` (new) | Public & Human Rights |
| Public Law | `judicial-review` | Public & Human Rights |
| Community Care | `community-care` | Public & Human Rights |
| Education | `education-law` | Public & Human Rights |
| Mental Health | `mental-health-law` | Public & Human Rights |
| Welfare Benefits | `benefits-appeals` | Public & Human Rights |
| Housing, HLPAS, Early Legal Advice | `housing-homelessness` | Public & Human Rights |
| Debt | `debt-management` | Debt & Insolvency |
| Clinical Negligence | `clinical-negligence` | Personal Injury |
| Actions against the Police (sic: "againt") | `human-rights` | Public & Human Rights |
| anything unmapped | `human-rights` (and a warning is logged) | |

A location with several areas of law produces one listing per category, using the existing
`<name>-<postcode>-<category>` id scheme.

## Running it

```bash
cd web
npm run db:migrate:data                 # first time only: creates legal_aid_providers + legal_aid_import_runs (data DB only)
npm run legal-aid:import                # DRY RUN (default): prints counts, writes nothing to DB or index
npm run legal-aid:import -- --apply     # real run
npm run legal-aid:import -- --apply --write-snapshot   # also refresh web/data/legal-aid-listings*.json
```

Flags: `--skip-unchanged` (exit early if the file hash matches the last successful run), `--force`, `--skip-index`,
`--skip-geo`, `--no-outreach`, `--file <xlsx>`, `--url <xlsx url>`, `--json`.

**Never run a plain `prisma migrate deploy`** (it targets Neon). Use `npm run db:migrate:data`.

`web/data/legal-aid-listings.json` is still bundled at build time (category pages, id hydration of search hits). The
monthly job updates Postgres + Typesense (what search serves) but not that snapshot; refresh it with
`--write-snapshot` in a PR when you want the category pages to catch up. The old Python/GitHub Action
(`web/scripts/update-legal-aid-listings-adl.py`, `monthly-legal-aid-ingest.yml`) is superseded and should be disabled.

## Monthly schedule on pravda (systemd user timer, NOT enabled by this PR)

Unit files: `infra/home/legal-aid-import.service` and `.timer` (same pattern as `link-check`). The timer runs on the
**6th and 22nd at 05:30** (GOV.UK says "the 20th" but recent files landed on the 4th and 15th); the run is a no-op
unless the file changed, so effectively one import per published edition.

```bash
cp infra/home/legal-aid-import.service infra/home/legal-aid-import.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now legal-aid-import.timer      # only after the PR is deployed and migrated
systemctl --user list-timers legal-aid-import.timer
journalctl --user -u legal-aid-import.service -n 50       # summary line + JSON event
```

Rollback: `systemctl --user disable --now legal-aid-import.timer`. Data rollback: rows are never deleted, so
re-running with a corrected file restores state; the previous snapshot JSON is in git.
