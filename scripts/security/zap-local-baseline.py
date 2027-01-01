#!/usr/bin/env python3
"""Non-destructive local ZAP Baseline using the daemon API.

Used only when Docker is unavailable. Spiders the target and waits for passive
scanning. Does not run an active scan.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path


def api(base: str, path: str, params: dict | None = None) -> dict:
    query = urllib.parse.urlencode(params or {})
    url = f"{base}{path}"
    if query:
        url = f"{url}?{query}"
    with urllib.request.urlopen(url, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_for_api(base: str, timeout: int = 240) -> None:
    deadline = time.time() + timeout
    last_error = None
    while time.time() < deadline:
        try:
            api(base, "/JSON/core/view/version/")
            return
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            time.sleep(2)
    raise RuntimeError(f"ZAP API did not start: {last_error}")


def main() -> int:
    if len(sys.argv) < 5:
        print("usage: zap-local-baseline.py <zap.sh> <target> <json_out> <spider_mins>", file=sys.stderr)
        return 3

    zap_sh, target, json_out, spider_mins = sys.argv[1:5]
    port = os.environ.get("ZAP_PORT", "8099")
    base = f"http://127.0.0.1:{port}"
    home = Path(json_out).resolve().parent / "zap-home"
    home.mkdir(parents=True, exist_ok=True)
    zap_log = Path(json_out).resolve().parent / "zap-daemon.log"
    zap_log_handle = zap_log.open("w", encoding="utf-8")

    proc = subprocess.Popen(
        [
            zap_sh,
            "-daemon",
            "-host",
            "127.0.0.1",
            "-port",
            port,
            "-dir",
            str(home),
            "-config",
            "api.disablekey=true",
            "-config",
            "api.addrs.addr.name=127.0.0.1",
            "-config",
            "api.addrs.addr.regex=false",
            "-config",
            "spider.maxDuration=" + str(spider_mins),
            "-config",
            "autoupdate.checkOnStart=false",
            "-config",
            "autoupdate.installAddonUpdates=false",
            "-config",
            "autoupdate.installScannerRules=false",
            "-config",
            "autoupdate.downloadNewRelease=false",
        ],
        stdout=zap_log_handle,
        stderr=subprocess.STDOUT,
    )
    try:
        wait_for_api(base)
        api(base, "/JSON/core/action/accessUrl/", {"url": target, "followRedirects": "true"})
        scan = api(
            base,
            "/JSON/spider/action/scan/",
            {"url": target, "maxChildren": "30", "recurse": "true", "subtreeOnly": "true"},
        )
        scan_id = scan.get("scan")
        deadline = time.time() + (int(spider_mins) * 60) + 30
        while time.time() < deadline:
            status = api(base, "/JSON/spider/view/status/", {"scanId": scan_id})
            if str(status.get("status")) == "100":
                break
            time.sleep(2)
        pscan_deadline = time.time() + 90
        while time.time() < pscan_deadline:
            remaining = api(base, "/JSON/pscan/view/recordsToScan/")
            if str(remaining.get("recordsToScan")) == "0":
                break
            time.sleep(2)
        alerts = api(base, "/JSON/core/view/alerts/", {"baseurl": target, "start": "0", "count": "5000"})
        grouped: dict[str, dict] = {}
        for alert in alerts.get("alerts") or []:
            key = f"{alert.get('pluginId')}|{alert.get('alert')}"
            item = grouped.setdefault(
                key,
                {
                    "pluginid": alert.get("pluginId"),
                    "alert": alert.get("alert") or alert.get("name"),
                    "riskcode": {"High": "3", "Medium": "2", "Low": "1", "Informational": "0"}.get(
                        alert.get("risk"), "0"
                    ),
                    "desc": alert.get("description") or "",
                    "solution": alert.get("solution") or "",
                    "instances": [],
                },
            )
            item["instances"].append(
                {
                    "uri": alert.get("url"),
                    "evidence": alert.get("evidence") or "",
                }
            )
        report = {"site": [{"@name": target, "alerts": list(grouped.values())}]}
        Path(json_out).write_text(json.dumps(report), encoding="utf-8")
        return 0
    finally:
        try:
            api(base, "/JSON/core/action/shutdown/")
        except Exception:
            proc.terminate()
        try:
            proc.wait(timeout=20)
        except Exception:
            proc.kill()
        zap_log_handle.close()


if __name__ == "__main__":
    sys.exit(main())
