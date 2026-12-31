#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
umask 077
DATE="$(TZ=Europe/London date +%F)"
OUT="${SECURITY_REPORT_DIR:-${ROOT}/security-reports/${DATE}}"
export SECURITY_REPORT_DIR="${OUT}"
export SECURITY_SCAN_TARGET_URL="${SECURITY_SCAN_TARGET_URL:-$(jq -r '.targetUrl' "${ROOT}/.github/security-scan.json")}"
mkdir -p "${OUT}"
chmod 700 "${OUT}"

BIN_DIR="${SECURITY_SCAN_BIN:-${ROOT}/.security-scan-bin}"
export PATH="${BIN_DIR}:${PATH}"
export GITLEAKS_BIN="${BIN_DIR}/gitleaks"
export OSV_SCANNER_BIN="${BIN_DIR}/osv-scanner"
export SEMGREP_BIN="${BIN_DIR}/semgrep"

echo "Writing reports to ${OUT}"
echo "Target URL: ${SECURITY_SCAN_TARGET_URL}"
echo "Commit: $(git -C "${ROOT}" rev-parse HEAD)"
echo "Branch: $(git -C "${ROOT}" rev-parse --abbrev-ref HEAD)"

run_step() {
  local name="$1"
  shift
  echo "::group::${name}"
  set +e
  "$@"
  local status=$?
  set -e
  echo "${name} exit=${status}"
  echo "::endgroup::"
  return 0
}

run_step "Install pinned scanners" bash "${ROOT}/scripts/security/install-tools.sh"
if [[ ! -x "${GITLEAKS_BIN}" || ! -x "${OSV_SCANNER_BIN}" || ! -x "${SEMGREP_BIN}" ]]; then
  node "${ROOT}/scripts/security/write-failed-scan.mjs" secrets "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "Pinned scanners failed to install."
  node "${ROOT}/scripts/security/write-failed-scan.mjs" sast "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "Pinned scanners failed to install."
  node "${ROOT}/scripts/security/write-failed-scan.mjs" dependencies "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "Pinned scanners failed to install."
fi

if [[ -x "${OSV_SCANNER_BIN}" ]]; then
  run_step "Dependency scan" node "${ROOT}/scripts/security/scan-deps.mjs"
else
  node "${ROOT}/scripts/security/write-failed-scan.mjs" dependencies "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "osv-scanner is not installed."
fi

if [[ -x "${GITLEAKS_BIN}" ]]; then
  run_step "Secret scan" bash "${ROOT}/scripts/security/scan-secrets.sh"
else
  node "${ROOT}/scripts/security/write-failed-scan.mjs" secrets "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "gitleaks is not installed."
fi

if [[ -x "${SEMGREP_BIN}" ]]; then
  run_step "Static analysis" bash "${ROOT}/scripts/security/scan-sast.sh"
else
  node "${ROOT}/scripts/security/write-failed-scan.mjs" sast "${OUT}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "semgrep is not installed."
fi

run_step "Application security checks" node "${ROOT}/scripts/security/scan-app.mjs"
run_step "Deployed HTTP probes" node "${ROOT}/scripts/security/scan-deployed.mjs"
run_step "OWASP ZAP Baseline" bash "${ROOT}/scripts/security/scan-zap.sh"

set +e
node "${ROOT}/scripts/security/aggregate-report.mjs"
AGG_STATUS=$?
set -e

# Copy a dated README into the artifact folder.
{
  echo "Legal Shaman security scan ${DATE}"
  echo "See summary.md for severity, location, evidence, and suggested fixes."
} > "${OUT}/README.txt"

exit "${AGG_STATUS}"
