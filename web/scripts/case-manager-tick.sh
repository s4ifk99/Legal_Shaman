#!/usr/bin/env bash
# Calls POST /api/case-manager/tick on the local web server. Used by case-manager-tick.timer.
# Reads CASE_MANAGER_CRON_SECRET (and optional CASE_MANAGER_TICK_URL) from the environment or .env.local.
set -euo pipefail
cd "$(dirname "$0")/.."

read_env() {
  local key="$1"
  if [ -n "${!key:-}" ]; then printf '%s' "${!key}"; return; fi
  [ -f .env.local ] || return 0
  grep -E "^${key}=" .env.local | tail -1 | cut -d= -f2- || true | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

SECRET="$(read_env CASE_MANAGER_CRON_SECRET)"
URL="$(read_env CASE_MANAGER_TICK_URL)"
URL="${URL:-http://127.0.0.1:3000/api/case-manager/tick}"
if [ -z "$SECRET" ]; then
  echo "case-manager-tick: CASE_MANAGER_CRON_SECRET not set; skipping" >&2
  exit 0
fi
curl --silent --show-error --fail --max-time 240 \
  -X POST -H "Authorization: Bearer ${SECRET}" "$URL" -o /dev/null \
  -w "case-manager-tick: HTTP %{http_code}\n"
