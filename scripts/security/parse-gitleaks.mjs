#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { finding, writeScannerResult } from "./lib.mjs";

const [outDir, startedAt, gitStatus, treeStatus, rawPath, treePath] = process.argv.slice(2);
const errors = [];
if (gitStatus !== "0") errors.push(`gitleaks git scan exit ${gitStatus}`);
if (treeStatus !== "0") errors.push(`gitleaks tree scan exit ${treeStatus}`);

function load(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    errors.push(`failed to parse ${path.basename(file)}: ${err.message}`);
    return [];
  }
}

const rows = [...load(rawPath), ...load(treePath)];
const seen = new Set();
const findings = [];
for (const row of rows) {
  const key = `${row.RuleID}|${row.File}|${row.StartLine}`;
  if (seen.has(key)) continue;
  seen.add(key);
  findings.push(
    finding({
      scanner: "gitleaks",
      category: "secrets",
      severity: "critical",
      title: row.RuleID || "secret detected",
      location: `${String(row.File || "unknown").replace(/^.*Legal_Shaman\//, "")}:${row.StartLine || "?"}`,
      evidence: `redacted match in ${String(row.File || "unknown").replace(/^.*Legal_Shaman\//, "")} line ${row.StartLine || "?"}; commit=${row.Commit || "working-tree"}`,
      fix: "Revoke and rotate the exposed credential, remove it from git history if committed, and store the replacement in the host secret manager.",
    }),
  );
}

writeScannerResult(outDir, "secrets", {
  status: errors.length ? "failed" : "completed",
  startedAt,
  error: errors.join(" | ") || null,
  notes: [
    "Gitleaks redact=100 is enabled; secret values are not written to reports.",
    `Unique findings: ${findings.length}`,
  ],
  findings,
});
process.exit(errors.length ? 2 : 0);
