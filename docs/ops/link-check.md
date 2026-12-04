# Weekly outbound link check

The site stores official help URLs in `web/data/signposting-resources.json`,
`web/lib/cases/free-services.ts`, `web/lib/cases/pro-bono-guide-knowledge.ts`
and a few related files. Run this checker after changing those files, and
weekly in production once the timer is enabled.

## Manual run

```bash
cd web
npm run check:resource-links
# or: npx tsx scripts/check-resource-links.ts --out /tmp/link-check-report.json
```

Exit `2` means one or more URLs are dead (404/410, DNS failure, timeout, or
connection error). `401`/`403`/`429` are reported as bot-blocked, not dead.

Canonical replacements live in `web/lib/resources/url-rewrites.ts` and are
applied at render time as well as in the source data.

## systemd user timer (not enabled automatically)

```bash
mkdir -p ~/.config/systemd/user ~/.local/share/legal-shaman
cp infra/home/link-check.service infra/home/link-check.timer ~/.config/systemd/user/
# Edit WorkingDirectory in the service if this host does not use
# ~/Projects/Legal Shaman/Signpost/web
systemctl --user daemon-reload
systemctl --user enable --now link-check.timer
systemctl --user status link-check.timer
```

Do not enable this on pravda until the unit's WorkingDirectory has been
pointed at the live tree and reviewed.
