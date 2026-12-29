# Carers draft guides

Draft situation guides for the unpaid carers hub (`/carers`). Kept **outside** `web/data/blog-drafts/YYYY-MM-DD/` so nightly promote and `wiki-published.json` / `wiki-index.json` are not touched until an editor deliberately publishes.

## Preview

- Hub: `/carers?preview=1`
- Guide: `/carers/<slug>?preview=1`
- Or set `CARERS_HUB_PUBLIC=true`, or list emails in `CARERS_PREVIEW_EMAILS` (same pattern as organic partner / Case Manager preview emails).

Drafts are `robots: noindex` while gated.

## Publish into the live wiki later

1. Copy an Approved `.md` into a normal batch folder under `web/data/blog-drafts/YYYY-MM-DD/`.
2. Add it to that batch `index.json` and set `decisions.json` to `Approved`.
3. Run `npm run blog:match-free -- --date YYYY-MM-DD --seed`.
4. Run `npm run wiki:promote-local-approved -- --date YYYY-MM-DD`.

`wikiDirForMatter` now routes carer / Care Act / CHC titles (and `matter: social_care`) under `Areas/Health and Injury/Social Care and Carers` (or Benefits / Work / Housing / LPA where the title clearly fits). They should not fall through to `Courts and Disputes/Starting a Claim`.

Do **not** hand edit `wiki-published.json` or the global `wiki-index.json` from this carers folder. Production may hold live only guide files that are not in git.
