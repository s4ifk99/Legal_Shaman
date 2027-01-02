#!/usr/bin/env bash
# Non-destructive OWASP ZAP Baseline scan of the deployed site.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${SECURITY_REPORT_DIR:?SECURITY_REPORT_DIR is required}"
CONFIG="${ROOT}/.github/security-scan.json"
TARGET="${SECURITY_SCAN_TARGET_URL:-$(jq -r '.targetUrl' "${CONFIG}")}"
IMAGE="$(jq -r '.scanners.zap.image' "${CONFIG}")"
SPIDER_MINS="$(jq -r '.zapSpiderMinutes' "${CONFIG}")"
MAX_MINS="$(jq -r '.zapMaxMinutes' "${CONFIG}")"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
JSON_REPORT="${OUT}/zap.raw.json"
HTML_REPORT="${OUT}/zap-baseline.html"
mkdir -p "${OUT}"

if [[ -z "${TARGET}" || "${TARGET}" == "null" ]]; then
  node "${ROOT}/scripts/security/write-failed-scan.mjs" zap "${OUT}" "${STARTED}" "Target URL could not be determined from repository configuration."
  exit 2
fi

PREFLIGHT_STATUS="$(curl -sS -o /dev/null -w '%{http_code}' -L --max-time 20 "${TARGET}" || true)"
if [[ ! "${PREFLIGHT_STATUS}" =~ ^2[0-9][0-9]$ ]]; then
  node "${ROOT}/scripts/security/write-failed-scan.mjs" zap "${OUT}" "${STARTED}" "Target URL ${TARGET} returned HTTP ${PREFLIGHT_STATUS:-none}; ZAP Baseline did not run."
  exit 2
fi

run_zap() {
  if command -v docker >/dev/null 2>&1; then
    docker pull "${IMAGE}"
    docker run --rm -t \
      -v "${OUT}:/zap/wrk/:rw" \
      -v "${ROOT}/scripts/security/zap-baseline.conf:/zap/wrk/zap-baseline.conf:ro" \
      "${IMAGE}" \
      zap-baseline.py \
      -t "${TARGET}" \
      -c zap-baseline.conf \
      -m "${SPIDER_MINS}" \
      -T "${MAX_MINS}" \
      -I \
      -J zap.raw.json \
      -r zap-baseline.html
    return $?
  fi

  echo "Docker is not available; attempting a local ZAP install for baseline scan."
  if ! command -v java >/dev/null 2>&1; then
    echo "Java is not available for a local ZAP install." >&2
    return 3
  fi
  local zap_home="${ROOT}/.security-scan-bin/zap"
  if [[ ! -x "${zap_home}/zap.sh" ]]; then
    mkdir -p "${ROOT}/.security-scan-bin"
    local tarball="${ROOT}/.security-scan-bin/ZAP_Linux.tar.gz"
    local tarball_sha
    tarball_sha="$(jq -r '.scanners.zap.linuxTarballSha256' "${CONFIG}")"
    curl -fL --retry 3 -o "${tarball}" "$(jq -r '.scanners.zap.linuxTarball' "${CONFIG}")"
    echo "${tarball_sha}  ${tarball}" | sha256sum -c -
    tar -xzf "${tarball}" -C "${ROOT}/.security-scan-bin"
    local extracted
    extracted="$(find "${ROOT}/.security-scan-bin" -maxdepth 1 -type d -name 'ZAP_*' | head -1)"
    rm -rf "${zap_home}"
    mv "${extracted}" "${zap_home}"
  fi
  if [[ -f "${zap_home}/zap-baseline.py" ]]; then
    (cd "${OUT}" && python3 "${zap_home}/zap-baseline.py" -t "${TARGET}" -c "${ROOT}/scripts/security/zap-baseline.conf" -m "${SPIDER_MINS}" -T "${MAX_MINS}" -I -J zap.raw.json -r zap-baseline.html)
    return $?
  fi
  if [[ -x "${zap_home}/zap.sh" ]]; then
    python3 "${ROOT}/scripts/security/zap-local-baseline.py" \
      "${zap_home}/zap.sh" "${TARGET}" "${JSON_REPORT}" "${SPIDER_MINS}"
    return $?
  fi
  echo "Local ZAP install is missing zap.sh; GitHub-hosted runners should use the pinned Docker image." >&2
  return 3
}

set +e
run_zap
ZAP_STATUS=$?
set -e

node "${ROOT}/scripts/security/parse-zap.mjs" "${OUT}" "${STARTED}" "${ZAP_STATUS}" "${TARGET}" "${JSON_REPORT}"
PARSE_STATUS=$?

# Keep the HTML report for humans, but strip any accidental secrets.
if [[ -f "${HTML_REPORT}" ]]; then
  node "${ROOT}/scripts/security/redact-file.mjs" "${HTML_REPORT}"
fi
rm -f "${JSON_REPORT}"
rm -rf "${OUT}/zap-home"
rm -f "${OUT}/zap-daemon.log"
exit "${PARSE_STATUS}"
