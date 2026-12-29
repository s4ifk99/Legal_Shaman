#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
umask 077
OUT="${SECURITY_REPORT_DIR:?SECURITY_REPORT_DIR is required}"
BIN="${GITLEAKS_BIN:-gitleaks}"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
RAW="${OUT}/gitleaks.raw.json"
TREE_RAW="${OUT}/gitleaks.tree.raw.json"
mkdir -p "${OUT}"
chmod 700 "${OUT}"
trap 'rm -f "${RAW}" "${TREE_RAW}"' EXIT

set +e
# History scan skips very large blobs to avoid runner OOM. Current large files
# are still covered by the working-tree scan below.
"${BIN}" git \
  --redact=100 \
  --config "${ROOT}/.gitleaks.toml" \
  --report-format json \
  --report-path "${RAW}" \
  --no-banner \
  --exit-code 0 \
  --max-target-megabytes 15 \
  "${ROOT}"
GIT_STATUS=$?
chmod 600 "${RAW}" 2>/dev/null || true

"${BIN}" dir \
  --redact=100 \
  --config "${ROOT}/.gitleaks.toml" \
  --report-format json \
  --report-path "${TREE_RAW}" \
  --no-banner \
  --exit-code 0 \
  --max-target-megabytes 120 \
  "${ROOT}"
TREE_STATUS=$?
chmod 600 "${TREE_RAW}" 2>/dev/null || true
set -e

node "${ROOT}/scripts/security/parse-gitleaks.mjs" "${OUT}" "${STARTED}" "${GIT_STATUS}" "${TREE_STATUS}" "${RAW}" "${TREE_RAW}"
exit $?
