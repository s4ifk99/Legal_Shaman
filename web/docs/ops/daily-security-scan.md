# Daily security scan

Scheduled GitHub Actions workflow: [`.github/workflows/daily-security-scan.yml`](../../../.github/workflows/daily-security-scan.yml)

This scan is read-only. It does not fix findings, commit, deploy, or run destructive tests. Source code stays on the GitHub runner and is not sent to external AI services.

## What is scanned

The repository is a Next.js 16 app in `web/` using npm (`web/package-lock.json`). Production is `https://www.legalshaman.com` (canonical origin in `web/middleware.ts` and `NEXT_PUBLIC_SITE_URL` in `web/.env.example`). The live host currently responds through Cloudflare. The GitHub repository homepage still lists `https://legal-shaman.vercel.app`, which also responds, but the configured public origin for this scan is the canonical `www` host.

| Check | Tool | Notes |
|---|---|---|
| Dependency vulnerabilities | `npm audit` and OSV-Scanner 2.8.1 | Uses `web/package-lock.json` and Python requirement files such as `scripts/exa/requirements-exa.txt` |
| Static analysis | Semgrep 1.190.0 with repo rules in `.semgrep/legal-shaman.yml` plus local OWASP, JavaScript, TypeScript, Node.js, and GitHub Actions packs | Metrics off; rules download, source stays on the runner; no Semgrep Cloud upload |
| Secret scanning | Gitleaks 8.30.1 | `--redact=100`; GitHub secret scanning remains enabled separately |
| App security review | `scripts/security/scan-app.mjs` | Auth, authorisation, exposed keys, injection, XSS, insecure config, sensitive user data |
| Deployed site | Unauthenticated GET probes plus OWASP ZAP 2.17.1 Baseline | Passive spider only; no active attacks. The Docker image is pinned to the 30 December 2026 stable rebuild of 2.17.1. Probes also check security headers and cookie flags |

Existing GitHub settings already enabled: secret scanning and push protection. Dependabot security updates are currently disabled. This workflow does not turn Dependabot on.

## Schedule and UK daylight saving

The intended run time is **02:00 Europe/London**.

GitHub Actions cron uses UTC and does not follow daylight saving time. The workflow therefore registers two crons:

- `0 1 * * *` which is 02:00 London during BST (UTC+1)
- `0 2 * * *` which is 02:00 London during GMT (UTC+0)

A gate job then runs the scan only when the cron matches the current London offset. Manual `workflow_dispatch` always runs.

Limitations:

- GitHub scheduled workflows are best-effort and can start late.
- The DST gate uses the London offset at start time, so a run delayed across a clock-change night can skip or (rarely) mis-fire. Use **Run workflow** if a day is missed.
- Scheduled workflows run from the default branch only. This workflow also checks out `main` (the repository default branch) on manual runs.

## Reports

Each run writes `security-reports/YYYY-MM-DD/` (London date) and uploads it as a workflow artifact named `security-scan-<run id>` with **14 day** retention. The public Actions summary shows only the result, counts, and scanner status. Full findings stay in the encrypted artifact. Local scan outputs, encrypted archives, and downloaded scanner binaries are gitignored (`security-reports/`, `security-reports-encrypted/`, `.security-scan-bin/`).

Each finding includes severity, file/line or URL, evidence, and a suggested fix. Secret values are redacted. Report files are written with owner-only permissions before encryption.

This repository is public. GitHub Actions artifacts on a public repository can be downloaded by anyone who can view the repo, so reports are encrypted with `SECURITY_SCAN_REPORT_KEY` before upload. Secret values are also redacted. Retention is 14 days.

## Pass / fail

| Result | Meaning | Workflow |
|---|---|---|
| `clean` | All required scanners completed; no findings | Success |
| `passed_with_lower_findings` | All required scanners completed; only medium/low/info findings | Success |
| `failed_findings` | At least one high or critical finding. If Semgrep also reported parse warnings, the report says SAST coverage is incomplete | Failed |
| `incomplete` | A required scanner failed to run or produced no report, or Semgrep parse warnings left no high findings to fail on | Failed, and **not** described as clean |

## Manual run

1. Open **Actions → Daily security scan → Run workflow**.
2. Wait for the `scan` job.
3. Download the `security-scan-*` artifact.

The workflow file must exist on the default branch before **Run workflow** appears. Until this change is merged, run locally:

```bash
bash scripts/security/run-all.sh
node --test scripts/security/security-scan.test.mjs
```

Local runs need Node 22, Python 3 with `venv` (`python3-venv` on Debian or Ubuntu), Java 21 if Docker is unavailable, and network access to download the pinned scanners. GitHub-hosted `ubuntu-latest` runners already provide those tools. The local Java fallback waits up to four minutes for the ZAP API and disables add-on auto update so the pinned 2.17.1 install stays stable.

## Settings and secrets

This repository is public, so plaintext Actions artifacts would be readable by anyone. Create the Actions secret **`SECURITY_SCAN_REPORT_KEY`** before the first scheduled run. The workflow encrypts reports with that key and refuses to upload plaintext. If the secret is missing, the workflow fails as incomplete.

Decrypt a downloaded artifact with:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -in security-scan-YYYY-MM-DD.tar.gz.enc -out security-scan-YYYY-MM-DD.tar.gz -pass env:SECURITY_SCAN_REPORT_KEY
tar -xzf security-scan-YYYY-MM-DD.tar.gz
```

Optional later:

- Keep GitHub secret scanning and push protection enabled.
- If Cloudflare bot protection blocks ZAP or the HTTP probes, allow the GitHub-hosted runner to reach `https://www.legalshaman.com` or run the workflow again after reviewing the incomplete report.
- Do not add production admin passwords or user accounts to this workflow. Authenticated or active ZAP scans are out of scope.

`GITHUB_TOKEN` uses `contents: read` at workflow level. The scan job also needs `actions: write` so it can upload the encrypted artifact. The workflow does not need `security-events` or `packages`.

## Permissions

```yaml
permissions:
  contents: read
```

The scan job adds:

```yaml
permissions:
  contents: read
  actions: write
```

Scanner versions and checksums are pinned in [`.github/security-scan.json`](../../../.github/security-scan.json). GitHub Actions are pinned to commit SHAs.
