#!/usr/bin/env bash
# Decide whether a scheduled run should execute at 02:00 Europe/London.
# GitHub Actions cron is UTC-only and does not observe daylight saving time.
set -euo pipefail

EVENT_NAME="${GITHUB_EVENT_NAME:-workflow_dispatch}"
SCHEDULE="${GITHUB_EVENT_SCHEDULE:-}"
OFFSET="$(TZ=Europe/London date +%z)"
LONDON_NOW="$(TZ=Europe/London date '+%Y-%m-%d %H:%M:%S %Z')"
HOUR="$(TZ=Europe/London date +%H)"

echo "london_now=${LONDON_NOW}"
echo "london_offset=${OFFSET}"
echo "london_hour=${HOUR}"
echo "event_name=${EVENT_NAME}"
echo "schedule=${SCHEDULE}"

should_run="false"
reason=""

if [[ "${EVENT_NAME}" == "workflow_dispatch" ]]; then
  should_run="true"
  reason="manual trigger"
elif [[ "${SCHEDULE}" == "0 1 * * *" && "${OFFSET}" == "+0100" ]]; then
  should_run="true"
  reason="BST window: 01:00 UTC is 02:00 Europe/London"
elif [[ "${SCHEDULE}" == "0 2 * * *" && "${OFFSET}" == "+0000" ]]; then
  should_run="true"
  reason="GMT window: 02:00 UTC is 02:00 Europe/London"
else
  reason="skipped: this UTC cron does not match the current London offset (DST gate)"
fi

echo "should_run=${should_run}"
echo "reason=${reason}"

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  {
    echo "should_run=${should_run}"
    echo "reason=${reason}"
    echo "london_now=${LONDON_NOW}"
  } >> "${GITHUB_OUTPUT}"
fi

if [[ "${should_run}" != "true" ]]; then
  echo "Scheduled security scan skipped. ${reason}"
fi
