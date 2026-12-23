#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${SECURITY_REPORT_DIR:?SECURITY_REPORT_DIR is required}"
BIN="${SEMGREP_BIN:-semgrep}"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
RAW="${OUT}/semgrep.raw.json"
mkdir -p "${OUT}"

TARGETS=()
for candidate in web static-site scripts infra; do
  if [[ -e "${ROOT}/${candidate}" ]]; then
    TARGETS+=("${ROOT}/${candidate}")
  fi
done

set +e
"${BIN}" scan \
  --config "${ROOT}/.semgrep/legal-shaman.yml" \
  --metrics=off \
  --disable-version-check \
  --json \
  --output "${RAW}" \
  --exclude node_modules \
  --exclude .next \
  --exclude web/data \
  --exclude security-reports \
  --exclude .security-scan-bin \
  --exclude scripts/security \
  "${TARGETS[@]}"
STATUS=$?
set -e

node "${ROOT}/scripts/security/parse-semgrep.mjs" "${OUT}" "${STARTED}" "${STATUS}" "${RAW}"
PARSE_STATUS=$?
rm -f "${RAW}"
exit "${PARSE_STATUS}"
