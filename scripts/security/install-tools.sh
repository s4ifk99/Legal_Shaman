#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONFIG="${ROOT}/.github/security-scan.json"
BIN_DIR="${SECURITY_SCAN_BIN:-${ROOT}/.security-scan-bin}"
mkdir -p "${BIN_DIR}"

GITLEAKS_VERSION="$(jq -r '.scanners.gitleaks.version' "${CONFIG}")"
GITLEAKS_SHA="$(jq -r '.scanners.gitleaks.linuxAmd64Sha256' "${CONFIG}")"
OSV_VERSION="$(jq -r '.scanners.osvScanner.version' "${CONFIG}")"
OSV_SHA="$(jq -r '.scanners.osvScanner.linuxAmd64Sha256' "${CONFIG}")"
SEMGREP_VERSION="$(jq -r '.scanners.semgrep.version' "${CONFIG}")"
SEMGREP_WHEEL="$(jq -r '.scanners.semgrep.linuxAmd64Wheel' "${CONFIG}")"
SEMGREP_SHA="$(jq -r '.scanners.semgrep.linuxAmd64Sha256' "${CONFIG}")"

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "missing required command: $1" >&2
    exit 1
  }
}

need_cmd curl
need_cmd tar
need_cmd sha256sum
need_cmd python3
need_cmd jq

ARCH="$(uname -m)"
if [[ "${ARCH}" != "x86_64" && "${ARCH}" != "amd64" ]]; then
  echo "Pinned scanner checksums in this workflow currently target linux amd64 runners (got ${ARCH})." >&2
  exit 1
fi

if [[ ! -x "${BIN_DIR}/gitleaks" ]]; then
  tmp="$(mktemp -d)"
  curl -fsSL -o "${tmp}/gitleaks.tgz" \
    "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
  echo "${GITLEAKS_SHA}  ${tmp}/gitleaks.tgz" | sha256sum -c -
  tar -xzf "${tmp}/gitleaks.tgz" -C "${tmp}" gitleaks
  install -m 0755 "${tmp}/gitleaks" "${BIN_DIR}/gitleaks"
  rm -rf "${tmp}"
fi

if [[ ! -x "${BIN_DIR}/osv-scanner" ]]; then
  curl -fsSL -o "${BIN_DIR}/osv-scanner" \
    "https://github.com/google/osv-scanner/releases/download/v${OSV_VERSION}/osv-scanner_linux_amd64"
  echo "${OSV_SHA}  ${BIN_DIR}/osv-scanner" | sha256sum -c -
  chmod 0755 "${BIN_DIR}/osv-scanner"
fi

if [[ ! -x "${BIN_DIR}/semgrep" ]]; then
  rm -rf "${BIN_DIR}/semgrep-venv"
  python3 -m venv "${BIN_DIR}/semgrep-venv"
  curl -fsSL -o "${BIN_DIR}/${SEMGREP_WHEEL}" \
    "https://files.pythonhosted.org/packages/3f/42/7f8434f18c4a915ef59b444d074ad8a57cbec65d45df284f21654f94789d/${SEMGREP_WHEEL}"
  echo "${SEMGREP_SHA}  ${BIN_DIR}/${SEMGREP_WHEEL}" | sha256sum -c -
  "${BIN_DIR}/semgrep-venv/bin/pip" install --disable-pip-version-check "${BIN_DIR}/${SEMGREP_WHEEL}"
  ln -sfn "${BIN_DIR}/semgrep-venv/bin/semgrep" "${BIN_DIR}/semgrep"
fi

"${BIN_DIR}/gitleaks" version
"${BIN_DIR}/osv-scanner" --version
"${BIN_DIR}/semgrep" --version
echo "tools installed in ${BIN_DIR}"
