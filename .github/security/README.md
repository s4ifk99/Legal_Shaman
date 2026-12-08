# Daily security scan

This workflow scans the latest default branch code and the public website. It does not fix, commit, or deploy. It does not send source code or user data to an external AI service.

The scanned app is the Next.js 16 project in `web/`, installed with npm and Node 22 (`web/package.json` engines and `web/package-lock.json`). `web/vercel.json` sets the Next.js framework and disables Vercel Git deployments. On 3, 4, 5, 6, 7, and 8 December 2026 `https://www.legalshaman.com` returned HTTP 200 through Cloudflare, with Next.js cache headers, and `https://legalshaman.com` redirected to that host. Repository docs still describe a Vercel project named `legal-shaman` and Cloudflare tunnels for home search and model services. The public site used by the baseline scan is `https://www.legalshaman.com`. A Python requirements file, `scripts/exa/requirements-exa.txt`, is included in dependency scanning. The repository already has scheduled ingest and sync workflows. It did not already have Dependabot, CodeQL, or a security scan workflow.

Scheduled runs start only after this file is on the default branch. Use **Run workflow** to start it manually.

## Schedule

The intended time is **02:00 Europe/London**, including British Summer Time.

GitHub Actions cron accepts UTC only, and a run can start late. The workflow therefore registers two slots:

- `0 1 * * *` (01:00 UTC), which is 02:00 London during British Summer Time
- `0 2 * * *` (02:00 UTC), which is 02:00 London during Greenwich Mean Time

A gate job runs the slot that matches 02:00 London on that civil date. The other slot records **skipped** and the scan job does not start. GitHub shows that scan job as Skipped. A green workflow run with a skipped scan job is not a scan and it is not a clean result.

If GitHub starts the matching slot late, the scan still runs while London time is 02:00 through 05:59. After 05:59 London time the matching slot fails and does not scan. That failure is a missed scan, not a clean result. The other UTC slot still succeeds without scanning, because it is not the London 02:00 slot. On the March and October clock changes, unit tests expect a single run rather than two.

GitHub can also disable scheduled workflows after 60 days without a repository update.

## What you must configure

Create a long random passphrase and store it as the Actions secret `SECURITY_SCAN_REPORT_KEY` (at least 16 characters). For example:

```bash
openssl rand -base64 32
```

Add it under Settings, Secrets and variables, Actions. Do not commit it.

The repository is public. Anyone signed in to GitHub can download artifacts from a public repository, so the job encrypts the report with AES-256-GCM before upload and refuses to upload plaintext. Artifact retention is 14 days.

No other secret is required. The ZAP target is read from the repository, not from an environment secret.

Decrypt a downloaded artifact locally:

```bash
SECURITY_SCAN_REPORT_KEY='your secret' \
  node .github/security/scripts/decrypt-report.mjs security-report-YYYY-MM-DD.bin ./report
```

## ZAP target

The baseline scan runs only when these four values are the same public `https` URL:

- `NEXT_PUBLIC_SITE_URL` in `web/.env.example`
- the `resolveSiteUrl()` fallback in `web/lib/email/config.ts`
- the `resolveSiteUrl()` fallback in `web/lib/email/triage-summary-template.ts`
- `metadataBase` in `web/app/layout.tsx`

If they disagree, or the value is not a public https URL, ZAP does not run and the workflow fails as incomplete. The scan will not guess a target.

Before the baseline starts, the job requests that URL. The baseline runs only when the response is HTTP 2xx and the final host is the configured site. A redirect between `www` and the apex host is accepted. A 502, 503, 504, or failed connection is requested up to three times. Any other status, including a Vercel `DEPLOYMENT_DISABLED` response, skips the baseline and fails the workflow as incomplete. An error page is not recorded as a clean website scan.

## Scanners

Versions are pinned in `versions.env`. Checksums and image digests were reconfirmed on 8 December 2026. Gitleaks 8.30.1, published 21 March 2026, is still the current GitHub release. osv-scanner 2.7.1, published 9 November 2026, is still the current release. Semgrep 1.188.0, published 2 December 2026, is the newest numbered image tag. Its index digest was recorded on 3 December 2026 and was unchanged on 6, 7, and 8 December 2026. `semgrep --version` in that image was 1.188.0 on 6, 7, and 8 December 2026. Docker Hub `canary` points at that same 1.188.0 index. Docker Hub `latest` points at the older 1.187.0 digest, so the workflow pins 1.188.0 by digest. The ZAP `stable` and `latest` index digests are the same and were recorded on 3 December 2026. They were unchanged on 6, 7, and 8 December 2026. That image tracks the latest stable ZAP release and refreshes add-ons at image build time. Upstream v2.17.1 was published on 29 November 2026 and is the newest GitHub release. The previous stable index, which tracked 2.17.0, is no longer the `stable` tag. GitHub Actions are pinned by commit: checkout v7.0.1, setup-node v7.2.0 (published 2 December 2026), and upload-artifact v7.0.2. Those tags still pointed at those commits on 8 December 2026. `zap.sh -version` in the pinned image was 2.17.1 on 6, 7, and 8 December 2026. On 13 November 2026 both `https://www.legalshaman.com` and `https://legalshaman.com` returned HTTP 402 with `x-vercel-error: DEPLOYMENT_DISABLED`. On 14, 15, 16, 17, and 19 November 2026 both hosts returned HTTP 200. On 18 November 2026 the apex host returned HTTP 200. `https://www.legalshaman.com` returned Cloudflare HTTP 502 on some requests and HTTP 200 on others. The baseline ran after a 200 response. A 502, 503, 504, or connection failure is retried twice. Any other status, including HTTP 402, is not retried. The baseline target remains `https://www.legalshaman.com`. On 2 December 2026 both hosts returned HTTP 200. The apex host redirected to `https://www.legalshaman.com/`. `zap.sh -version` and the baseline report `@version` were both 2.17.1. That baseline stdout reported 2031 URLs, FAIL-NEW 0, WARN-NEW 8, 69 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. On 3 December 2026 the same baseline image reported `@version` 2.17.1, 2031 URLs, FAIL-NEW 0, WARN-NEW 8, 69 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The single HTML `POST` token is the plugin 10031 description, not a request. On 4 December 2026 `https://www.legalshaman.com` again returned HTTP 200 through Cloudflare, with Next.js cache headers, and `https://legalshaman.com` returned HTTP 301 to `https://www.legalshaman.com/`. The baseline of commit `03eb6ba` used the same pinned image. `zap.sh -version` and the report `@version` were 2.17.1. Stdout reported 2031 URLs, FAIL-NEW 0, WARN-NEW 8, 69 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The single HTML `POST` token is the plugin 10031 description, not a request. On 5 December 2026 the same hosts behaved the same way: `https://www.legalshaman.com` returned HTTP 200 through Cloudflare with Next.js cache headers, and `https://legalshaman.com` returned HTTP 301 to `https://www.legalshaman.com/`. The baseline of the same commit `03eb6ba` used the same pinned image. `zap.sh -version` and the report `@version` were 2.17.1. Stdout reported 2012 URLs, FAIL-NEW 0, WARN-NEW 8, 69 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The single HTML `POST` token is the plugin 10031 description, not a request. The spider is capped at 5 minutes, so the crawled URL count can differ between runs. The 5 December local scan of commit `03eb6ba` finished as `high_or_critical`, not clean. All six scanners completed. Counts were 14 critical, 198 high, 289 medium, 41 low, and 6 info. That is 3 more high and 1 more medium than 4 December. Critical packages were still `next@16.0.10`, `cross-spawn@7.0.6`, `tar@7.5.15`, and `certifi@2026.7.22`. Application highs were unchanged: a password reset URL is logged at `web/lib/auth/password-reset.ts:53`, `dangerouslySetInnerHTML` is used at `web/components/ui/chart.tsx:83` and `web/app/dev/blog-review/blog-review-client.tsx:200`, and `.github/workflows/legal-knowledge-eval.yml` interpolates workflow input into a shell script at lines 66 and 68. Semgrep 1.188.0 reported 27 findings, including that workflow injection at line 65 and an insecure request at `web/scripts/reddit-coherence-10-eval.ts:390`. Five parse warnings remained, so those lines were not fully analysed: `legal-knowledge-eval.yml` line 65 (two records), `web/lib/legal-knowledge/types.ts:155`, `web/lib/legal-search/search-diagnostics.ts:332`, and `web/lib/reddit-search/rss.ts:18`. gitleaks found no secrets in the current tree. On 6 December 2026 `https://www.legalshaman.com` again returned HTTP 200 through Cloudflare, with Next.js cache headers, and `https://legalshaman.com` returned HTTP 301 to `https://www.legalshaman.com/`. The baseline of the same commit `03eb6ba` used the same pinned image. `zap.sh -version` and the report `@version` were 2.17.1. Stdout reported 2012 URLs, FAIL-NEW 0, WARN-NEW 8, 69 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The single HTML `POST` token is the plugin 10031 description, not a request. The 6 December local scan of commit `03eb6ba` finished as `high_or_critical`, not clean. All six scanners completed. Counts were 14 critical, 201 high, 290 medium, 41 low, and 6 info. That is 3 more high and 1 more medium than 5 December. Critical packages were still `next@16.0.10`, `cross-spawn@7.0.6`, `tar@7.5.15`, and `certifi@2026.7.22`. Application highs were unchanged: a password reset URL is logged at `web/lib/auth/password-reset.ts:53`, `dangerouslySetInnerHTML` is used at `web/components/ui/chart.tsx:83` and `web/app/dev/blog-review/blog-review-client.tsx:200`, and `.github/workflows/legal-knowledge-eval.yml` interpolates workflow input into a shell script at lines 66 and 68. Semgrep 1.188.0 reported 27 findings, including that workflow injection at line 65 and an insecure request at `web/scripts/reddit-coherence-10-eval.ts:390`. Five parse warnings remained, so those lines were not fully analysed: `legal-knowledge-eval.yml` line 65 (two records), `web/lib/legal-knowledge/types.ts:155`, `web/lib/legal-search/search-diagnostics.ts:332`, and `web/lib/reddit-search/rss.ts:18`. gitleaks found no secrets in the current tree.

On 7 December 2026 `https://www.legalshaman.com` again returned HTTP 200 through Cloudflare, with Next.js cache headers, and `https://legalshaman.com` returned HTTP 301 to `https://www.legalshaman.com/`. The baseline of the same commit `03eb6ba` used the same pinned image. `zap.sh -version` and the report `@version` were 2.17.1. Stdout reported 2010 URLs, FAIL-NEW 0, WARN-NEW 8, 68 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The baseline summary also lists rule 10031 as PASS. The single HTML `POST` token is the plugin 10031 description, not a request. The spider is capped at 5 minutes, so the crawled URL count can differ between runs. The 7 December local scan of commit `03eb6ba` finished as `high_or_critical`, not clean. All six scanners completed. Counts were 14 critical, 201 high, 290 medium, 41 low, and 6 info, the same severity counts as 6 December. Critical packages were still `next@16.0.10`, `cross-spawn@7.0.6`, `tar@7.5.15`, and `certifi@2026.7.22`. Application highs were unchanged: a password reset URL is logged at `web/lib/auth/password-reset.ts:53`, `dangerouslySetInnerHTML` is used at `web/components/ui/chart.tsx:83` and `web/app/dev/blog-review/blog-review-client.tsx:200`, and `.github/workflows/legal-knowledge-eval.yml` interpolates workflow input into a shell script at lines 66 and 68. Semgrep 1.188.0 reported 27 findings, including that workflow injection at line 65 and an insecure request at `web/scripts/reddit-coherence-10-eval.ts:390`. Five parse warnings remained, so those lines were not fully analysed: `legal-knowledge-eval.yml` line 65 (two records), `web/lib/legal-knowledge/types.ts:155`, `web/lib/legal-search/search-diagnostics.ts:332`, and `web/lib/reddit-search/rss.ts:18`. Those warnings do not cite line 67 or `search-diagnostics.ts:488`. gitleaks found no secrets in the current tree.

On 8 December 2026 `https://www.legalshaman.com` again returned HTTP 200 through Cloudflare, with Next.js cache headers (`x-nextjs-cache: HIT`), and `https://legalshaman.com` returned HTTP 301 to `https://www.legalshaman.com/`. The baseline of the same commit `03eb6ba` used the same pinned image. `zap.sh -version` and the report `@version` were 2.17.1. Stdout reported 2010 URLs, FAIL-NEW 0, WARN-NEW 8, 68 GET requests, and 0 POST requests. There were no high ZAP alerts. Plugin 10031 remained informational. The baseline summary also lists rule 10031 as PASS. The single HTML `POST` token is the plugin 10031 description, not a request. The 8 December local scan of commit `03eb6ba` finished as `high_or_critical`, not clean. All six scanners completed. Counts were 14 critical, 205 high, 290 medium, 41 low, and 6 info. That is 4 more high than 7 December, and the other severities are unchanged. The four new highs are two `tar@7.5.15` advisories published on 7 December 2026, `GHSA-343g-5v7x-x325` and `GHSA-5qxq-cgm8-6j7r` (both score 7.1), each reported by npm audit and by osv-scanner. Critical packages were still `next@16.0.10`, `cross-spawn@7.0.6`, `tar@7.5.15`, and `certifi@2026.7.22`. Application highs were unchanged: a password reset URL is logged at `web/lib/auth/password-reset.ts:53`, `dangerouslySetInnerHTML` is used at `web/components/ui/chart.tsx:83` and `web/app/dev/blog-review/blog-review-client.tsx:200`, and `.github/workflows/legal-knowledge-eval.yml` interpolates workflow input into a shell script at lines 66 and 68. Semgrep 1.188.0 reported 27 findings, including that workflow injection at line 65 and an insecure request at `web/scripts/reddit-coherence-10-eval.ts:390`. Five parse warnings remained, so those lines were not fully analysed: `legal-knowledge-eval.yml` line 65 (two records), `web/lib/legal-knowledge/types.ts:155`, `web/lib/legal-search/search-diagnostics.ts:332`, and `web/lib/reddit-search/rss.ts:18`. Those warnings do not cite line 67 or `search-diagnostics.ts:488`. gitleaks found no secrets in the current tree.

| Scanner | Role |
| --- | --- |
| npm audit | Vulnerabilities in `web/package-lock.json`. npm audit sends package names and versions to the npm advisory service. It does not upload source code. No `npm audit fix`. |
| osv-scanner 2.7.1 | Same lockfile, plus `scripts/exa/requirements-exa.txt`. Package names and versions are sent to the OSV / deps.dev services. Source code is not. No `osv-scanner fix`. |
| gitleaks 8.30.1 | Working tree only, with `--redact=100`. Git history is not scanned. `data/`, `web/data/`, and files over 2 MB are skipped. |
| Application checks | Local Node checks for authentication, authorisation, exposed keys, injection, XSS, insecure configuration, and sensitive user data. |
| Semgrep 1.188.0 | Local `semgrep scan` in a pinned image. Metrics and Semgrep App are off. `semgrep ci` is not used. Community rule packs, including GitHub Actions, are downloaded. Source is mounted read only. Parse warnings are listed. If they are the only gap, the result is incomplete rather than clean. |
| OWASP ZAP baseline | Unauthenticated passive baseline of the public site. The pinned index digest is the `stable` tag reconfirmed on 8 December 2026. `zap.sh -version` in that image was 2.17.1 on 8 December 2026. The job uses `zap-baseline.py --autooff` so the spider honours `spider.postform=false`. It does not POST forms, log in, or run an active attack policy. Add-ons are not updated at runtime (`-silent`), and ZAP telemetry is off. Spider cap 5 minutes, depth 4, passive scan cap 20 minutes. A traditional spider can still request GET URLs, including GET forms. |

## Results

The job summary prints one of these:

- `clean`: every scanner completed, Semgrep reported no parse warnings, and there are no high or critical findings. Medium and low findings can still be in the report.
- `high_or_critical`: every scanner completed and at least one high or critical finding is present. The job fails. Semgrep parse warnings are named in the reason and do not hide those findings.
- `incomplete`: one or more scanners failed, Semgrep left files unparsed and there is no high or critical finding, or the encrypted artifact was not stored. The job fails. This is not a clean result, even when some scanners found nothing.
- `skipped`: the UTC slot is not the London 02:00 window. No scan ran.

High and critical findings fail the workflow. Medium and low findings are reported and do not, by themselves, fail it.

Reports include severity, file and line or URL, redacted evidence, and a suggested fix. Secret values are redacted in the report and in the job log. Query-string values and email addresses are redacted too, so a GET form the spider requests does not keep its field values. Parameter names stay in the URL.

## Permissions

The workflow token can read repository contents and upload artifacts (`contents: read`, `actions: write`). It cannot write code, open pull requests, or deploy.
