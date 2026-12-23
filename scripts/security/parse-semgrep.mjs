#!/usr/bin/env node
import fs from "node:fs";
import { finding, writeScannerResult } from "./lib.mjs";

const [outDir, startedAt, statusCode, rawPath] = process.argv.slice(2);
const errors = [];
if (!fs.existsSync(rawPath)) {
  errors.push("semgrep did not write a JSON report");
}

let findings = [];
if (fs.existsSync(rawPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    const fatal = (parsed.errors || []).filter((err) =>
      /invalid configuration|Invalid YAML|Rule parse error/i.test(err.message || err.type || ""),
    );
    if (fatal.length) {
      errors.push(`semgrep reported ${fatal.length} rule or config errors`);
    }
    findings = (parsed.results || []).map((row) =>
      finding({
        scanner: "semgrep",
        category: row.extra?.metadata?.category || "sast",
        severity: row.extra?.severity || "medium",
        title: row.check_id,
        location: `${row.path}:${row.start?.line || "?"}`,
        evidence: (row.extra?.message || row.check_id).slice(0, 500),
        fix: "Inspect the cited line, remove the unsafe sink or add validation/sanitisation, then re-run the scan.",
      }),
    );
  } catch (err) {
    errors.push(`semgrep JSON parse failed: ${err.message}`);
  }
}

if (statusCode !== "0" && statusCode !== "1") {
  errors.push(`semgrep exit ${statusCode}`);
}

writeScannerResult(outDir, "sast", {
  status: errors.length ? "failed" : "completed",
  startedAt,
  error: errors.join(" | ") || null,
  notes: [
    "Semgrep ran locally with metrics disabled. Source code was not uploaded to Semgrep Cloud or any AI service.",
    `Findings: ${findings.length}`,
  ],
  findings,
});
process.exit(errors.length ? 2 : 0);
