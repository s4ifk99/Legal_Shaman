#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { finding, repoRoot, writeScannerResult } from "./lib.mjs";

const [outDir, startedAt, statusCode, rawPath] = process.argv.slice(2);
const errors = [];
if (!fs.existsSync(rawPath)) {
  errors.push("semgrep did not write a JSON report");
}

let findings = [];
let parseWarnings = 0;
if (fs.existsSync(rawPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    const reportedErrors = parsed.errors || [];
    const fatal = reportedErrors.filter((err) =>
      /invalid configuration|Invalid YAML|Rule parse error/i.test(err.message || err.type || ""),
    );
    if (fatal.length) {
      errors.push(`semgrep reported ${fatal.length} rule or config errors`);
    }
    parseWarnings = reportedErrors.filter((err) =>
      /parse|syntax|PartialParsing|OtherParseError/i.test(`${err.type || ""} ${err.message || ""}`),
    ).length;
    const root = repoRoot();
    findings = (parsed.results || []).map((row) => {
      const relative = path.isAbsolute(row.path) ? path.relative(root, row.path) : row.path;
      return finding({
        scanner: "semgrep",
        category: row.extra?.metadata?.category || "sast",
        severity: row.extra?.severity || "medium",
        title: row.check_id,
        location: `${relative}:${row.start?.line || "?"}`,
        evidence: (row.extra?.message || row.check_id).slice(0, 500),
        fix: "Inspect the cited line, remove the unsafe sink or add validation/sanitisation, then re-run the scan.",
      });
    });
  } catch (err) {
    errors.push(`semgrep JSON parse failed: ${err.message}`);
  }
}

if (statusCode !== "0" && statusCode !== "1") {
  errors.push(`semgrep exit ${statusCode}`);
}

const notes = [
  "Semgrep ran locally with metrics disabled. Source code was not uploaded to Semgrep Cloud or any AI service.",
  `Findings: ${findings.length}`,
];
if (parseWarnings) {
  notes.push(
    `Parse warnings: ${parseWarnings}. Some files were only partially parsed, so SAST coverage is incomplete.`,
  );
}

writeScannerResult(outDir, "sast", {
  status: errors.length ? "failed" : "completed",
  startedAt,
  error: errors.join(" | ") || null,
  notes,
  findings,
  parseWarnings,
});
process.exit(errors.length ? 2 : 0);
