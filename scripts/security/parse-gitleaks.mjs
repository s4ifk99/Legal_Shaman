#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { finding, repoRoot, writeScannerResult } from "./lib.mjs";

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
const root = repoRoot();

function relativeFile(file) {
  const value = String(file || "unknown");
  if (path.isAbsolute(value)) {
    const relative = path.relative(root, value);
    if (relative && !relative.startsWith("..")) return relative.replaceAll("\\", "/");
  }
  return value.replaceAll("\\", "/");
}

for (const row of rows) {
  const key = `${row.RuleID}|${row.File}|${row.StartLine}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const file = relativeFile(row.File);
  findings.push(
    finding({
      scanner: "gitleaks",
      category: "secrets",
      severity: "critical",
      title: row.RuleID || "secret detected",
      location: `${file}:${row.StartLine || "?"}`,
      evidence: `redacted match in ${file} line ${row.StartLine || "?"}; commit=${row.Commit || "working-tree"}`,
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
