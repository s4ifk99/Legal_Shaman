#!/usr/bin/env node
import fs from "node:fs";
import { finding, writeScannerResult } from "./lib.mjs";

const [outDir, startedAt, zapStatus, target, jsonReport] = process.argv.slice(2);
const errors = [];
const findings = [];
const notes = [
  "OWASP ZAP Baseline is passive: spider plus passive rules only. No active attacks were run.",
];

function mapRisk(risk) {
  const value = String(risk || "").toLowerCase();
  if (value === "3" || value === "high") return "high";
  if (value === "2" || value === "medium") return "medium";
  if (value === "1" || value === "low") return "low";
  return "info";
}

if (!fs.existsSync(jsonReport)) {
  errors.push(
    zapStatus === "3"
      ? "ZAP Baseline could not run (Docker/Java/ZAP unavailable or target unreachable)."
      : `ZAP Baseline did not produce JSON (exit ${zapStatus}).`,
  );
} else {
  try {
    const parsed = JSON.parse(fs.readFileSync(jsonReport, "utf8"));
    const sites = parsed.site || parsed.sites || [];
    for (const site of sites) {
      for (const alert of site.alerts || []) {
        const instances = alert.instances || [{}];
        const first = instances[0] || {};
        findings.push(
          finding({
            scanner: "zap-baseline",
            category: "deployed-dast",
            severity: mapRisk(alert.riskcode ?? alert.riskdesc ?? alert.risk),
            title: alert.alert || alert.name || "ZAP alert",
            location: first.uri || site["@name"] || target,
            evidence: [
              alert.desc ? String(alert.desc).replace(/<[^>]+>/g, " ").slice(0, 300) : null,
              first.evidence ? `evidence=${first.evidence}` : null,
              `instances=${instances.length}`,
            ]
              .filter(Boolean)
              .join(" | "),
            fix: alert.solution
              ? String(alert.solution).replace(/<[^>]+>/g, " ").slice(0, 400)
              : "Review the ZAP alert and apply the recommended header or application fix.",
          }),
        );
      }
    }
    notes.push(`ZAP reported ${findings.length} alert types.`);
  } catch (err) {
    errors.push(`ZAP JSON parse failed: ${err.message}`);
  }
}

// zap-baseline.py: 0 success, 1 fail, 2 warn, 3 error. 1 and 2 still mean the scan ran.
if (!["0", "1", "2"].includes(String(zapStatus)) && fs.existsSync(jsonReport) === false) {
  errors.push(`ZAP Baseline exit ${zapStatus}`);
}

writeScannerResult(outDir, "zap", {
  status: errors.length ? "failed" : "completed",
  startedAt,
  error: errors.join(" | ") || null,
  notes,
  findings,
});
process.exit(errors.length ? 2 : 0);
