#!/usr/bin/env bash
# Encrypt dated reports before upload. This repository is public, so plaintext
# artifacts would be readable by anyone who can view Actions.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="${ROOT}/security-reports"
OUT="${ROOT}/security-reports-encrypted"
DATE="$(TZ=Europe/London date +%F)"

if [[ -z "${SECURITY_SCAN_REPORT_KEY:-}" ]]; then
  echo "SECURITY_SCAN_REPORT_KEY is not set. Refusing to upload plaintext reports from a public repository." >&2
  exit 2
fi

if [[ ! -d "${SRC}" ]]; then
  echo "security-reports directory is missing; nothing to encrypt." >&2
  exit 2
fi

rm -rf "${OUT}"
mkdir -p "${OUT}"
tar -C "${ROOT}" -czf "${OUT}/security-scan-${DATE}.tar.gz" security-reports
openssl enc -aes-256-cbc -pbkdf2 -salt \
  -in "${OUT}/security-scan-${DATE}.tar.gz" \
  -out "${OUT}/security-scan-${DATE}.tar.gz.enc" \
  -pass env:SECURITY_SCAN_REPORT_KEY
rm -f "${OUT}/security-scan-${DATE}.tar.gz"
cat > "${OUT}/README.txt" <<EOF
Encrypted Legal Shaman security scan for ${DATE}.
Decrypt with:
  openssl enc -d -aes-256-cbc -pbkdf2 -in security-scan-${DATE}.tar.gz.enc -out security-scan-${DATE}.tar.gz -pass env:SECURITY_SCAN_REPORT_KEY
  tar -xzf security-scan-${DATE}.tar.gz
EOF
echo "Encrypted reports written to ${OUT}"
