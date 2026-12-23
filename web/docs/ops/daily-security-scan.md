# Daily security scan

Scheduled GitHub Actions workflow: [`.github/workflows/daily-security-scan.yml`](../../../.github/workflows/daily-security-scan.yml)

This scan is read-only. It does not fix findings, commit, deploy, or run destructive tests. Source code stays on the GitHub runner and is not sent to external AI services.

## What is scanned

The repository is a Next.js 16 app in `web/` using npm (`web/package-lock.json`). Production is `https://www.legalshaman.com` (canonical origin in `web/middleware.ts` and `NEXT_PUBLIC_SITE_URL` in `web/.env.example`). The live host currently responds through Cloudflare.

| Check | Tool | Notes |
|---|---|---|
| Dependency vulnerabilities | `npm audit` and OSV-Scanner 2.8.1 | Uses `web/package-lock.json` |
| Static analysis | Semgrep 1.190.0 with repo rules in `.semgrep/legal-shaman.yml` | Metrics off; no Semgrep Cloud upload |
| Secret scanning | Gitleaks 8.30.1 | `--redact=100`; GitHub secret scanning remains enabled separately |
| App security review | `scripts/security/scan-app.mjs` | Auth, authorisation, exposed keys, injection, XSS, insecure config, sensitive user data |
| Deployed site | Unauthenticated GET probes plus OWASP ZAP 2.17.1 Baseline | Passive spider only; no active attacks |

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

Each run writes `security-reports/YYYY-MM-DD/` (London date) and uploads it as a workflow artifact named `security-scan-<run id>` with **14 day** retention.

Each finding includes severity, file/line or URL, evidence, and a suggested fix. Secret values are redacted.

This repository is public. GitHub does not offer private Actions artifacts on public repositories: anyone who can read the repo can download artifacts. Reports are redacted and retention is short for that reason. Do not put live secrets in findings.

## Pass / fail

| Result | Meaning | Workflow |
|---|---|---|
| `clean` | All required scanners completed; no findings | Success |
| `passed_with_lower_findings` | All required scanners completed; only medium/low/info findings | Success |
| `failed_findings` | All required scanners completed; at least one high or critical finding | Failed |
| `incomplete` | A required scanner failed to run or produced no report | Failed, and **not** described as clean |

## Manual run

1. Open **Actions → Daily security scan → Run workflow**.
2. Wait for the `scan` job.
3. Download the `security-scan-*` artifact.

The workflow file must exist on the default branch before **Run workflow** appears. Until this change is merged, run locally:

```bash
bash scripts/security/run-all.sh
```

## Settings and secrets

No extra repository secrets are required for the current unauthenticated baseline.

Optional later:

- Keep GitHub secret scanning and push protection enabled.
- If Cloudflare bot protection blocks ZAP or the HTTP probes, allow the GitHub-hosted runner to reach `https://www.legalshaman.com` or run the workflow again after reviewing the incomplete report.
- Do not add production admin passwords or user accounts to this workflow. Authenticated or active ZAP scans are out of scope.

`GITHUB_TOKEN` is used only with `contents: read`. The workflow does not need `security-events`, `packages`, or write permissions.

## Permissions

```yaml
permissions:
  contents: read
```

Scanner versions and checksums are pinned in [`.github/security-scan.json`](../../../.github/security-scan.json). GitHub Actions are pinned to commit SHAs.
