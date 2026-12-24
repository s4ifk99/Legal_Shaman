#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  finding,
  loadConfig,
  repoRoot,
  writeScannerResult,
} from "./lib.mjs";

const root = repoRoot();
const outDir = process.env.SECURITY_REPORT_DIR;
if (!outDir) {
  console.error("SECURITY_REPORT_DIR is required");
  process.exit(2);
}

const startedAt = new Date().toISOString();
const findings = [];
const notes = [];
const errors = [];

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    ...opts,
  });
}

function mapNpmSeverity(value) {
  const sev = String(value || "").toLowerCase();
  if (sev === "critical") return "critical";
  if (sev === "high") return "high";
  if (sev === "moderate" || sev === "medium") return "medium";
  if (sev === "low") return "low";
  return "info";
}

const lockfile = path.join(root, "web/package-lock.json");
if (!fs.existsSync(lockfile)) {
  writeScannerResult(outDir, "dependencies", {
    status: "failed",
    startedAt,
    error: "web/package-lock.json is missing; npm dependency scan could not run.",
    findings: [],
  });
  process.exit(2);
}

const audit = run("npm", ["audit", "--json", "--package-lock-only"], {
  cwd: path.join(root, "web"),
});
if (!audit.stdout) {
  errors.push(`npm audit produced no JSON output: ${audit.stderr || audit.error || "unknown error"}`);
} else {
  try {
    const parsed = JSON.parse(audit.stdout);
    const vulns = parsed.vulnerabilities || {};
    for (const [name, vuln] of Object.entries(vulns)) {
      const via = Array.isArray(vuln.via) ? vuln.via : [];
      const titles = via
        .map((item) => (typeof item === "string" ? item : item.title || item.name))
        .filter(Boolean);
      const urls = via
        .map((item) => (typeof item === "object" ? item.url : null))
        .filter(Boolean);
      findings.push(
        finding({
          scanner: "npm-audit",
          category: "dependency",
          severity: mapNpmSeverity(vuln.severity),
          title: `${name}: ${titles[0] || "known vulnerability"}`,
          location: `web/package-lock.json (${name}@${vuln.range || "unknown"})`,
          evidence: [
            `severity=${vuln.severity}`,
            `range=${vuln.range || "n/a"}`,
            urls[0] ? `advisory=${urls[0]}` : null,
            vuln.fixAvailable ? `fixAvailable=${JSON.stringify(vuln.fixAvailable)}` : "fixAvailable=false",
          ]
            .filter(Boolean)
            .join("; "),
          fix: vuln.fixAvailable
            ? `Upgrade ${name} using npm audit guidance in web/. Do not auto-apply from this scan.`
            : `Review advisory for ${name} and upgrade or replace the dependency when a fix exists.`,
        }),
      );
    }
    notes.push(`npm audit reported ${Object.keys(vulns).length} vulnerable package entries.`);
  } catch (err) {
    errors.push(`npm audit JSON parse failed: ${err.message}`);
  }
}

const osvBin = process.env.OSV_SCANNER_BIN || "osv-scanner";
const osv = run(osvBin, ["--format", "json", "-L", lockfile], { cwd: root });
if (osv.error || (osv.status !== 0 && osv.status !== 1)) {
  errors.push(`osv-scanner failed: ${osv.stderr || osv.error || `exit ${osv.status}`}`);
} else if (!osv.stdout) {
  notes.push("osv-scanner returned no JSON; treating as zero findings only if exit code was 0.");
  if (osv.status !== 0) {
    errors.push(`osv-scanner exit ${osv.status} with empty output`);
  }
} else {
  try {
    const parsed = JSON.parse(osv.stdout);
    const results = parsed.results || [];
    let count = 0;
    for (const result of results) {
      for (const pkg of result.packages || []) {
        for (const vuln of pkg.vulnerabilities || []) {
          count += 1;
          const severity =
            vuln.database_specific?.severity ||
            vuln.severity?.[0]?.score ||
            pkg.groups?.find((g) => (g.ids || []).includes(vuln.id))?.max_severity ||
            "medium";
          let mapped = severity;
          const numeric = Number(severity);
          if (!Number.isNaN(numeric) && String(severity).match(/^[0-9.]+$/)) {
            if (numeric >= 9) mapped = "critical";
            else if (numeric >= 7) mapped = "high";
            else if (numeric >= 4) mapped = "medium";
            else mapped = "low";
          }
          findings.push(
            finding({
              scanner: "osv-scanner",
              category: "dependency",
              severity: mapped,
              title: `${pkg.package?.name || "package"} ${vuln.id}`,
              location: `web/package-lock.json (${pkg.package?.name}@${pkg.package?.version || "?"})`,
              evidence: `${vuln.summary || vuln.id}; aliases=${(vuln.aliases || []).join(",") || "none"}`,
              fix: `Upgrade or replace ${pkg.package?.name} to a version that is not affected by ${vuln.id}.`,
            }),
          );
        }
      }
    }
    notes.push(`osv-scanner reported ${count} vulnerability matches.`);
  } catch (err) {
    errors.push(`osv-scanner JSON parse failed: ${err.message}`);
  }
}

const pythonLocks = [
  "requirements.txt",
  "pyproject.toml",
  "Pipfile.lock",
  "scripts/exa/requirements-exa.txt",
].filter((name) => fs.existsSync(path.join(root, name)));
if (pythonLocks.length === 0) {
  notes.push("No Python dependency file found; Python dependency scan not applicable.");
} else {
  for (const lock of pythonLocks) {
    const py = run(osvBin, ["--format", "json", "-L", path.join(root, lock)], { cwd: root });
    if (py.error || (py.status !== 0 && py.status !== 1)) {
      errors.push(`osv-scanner failed for ${lock}: ${py.stderr || py.error || `exit ${py.status}`}`);
      continue;
    }
    if (!py.stdout) {
      notes.push(`osv-scanner returned no JSON for ${lock}.`);
      if (py.status !== 0) errors.push(`osv-scanner exit ${py.status} for ${lock} with empty output`);
      continue;
    }
    try {
      const parsed = JSON.parse(py.stdout);
      let count = 0;
      for (const result of parsed.results || []) {
        for (const pkg of result.packages || []) {
          for (const vuln of pkg.vulnerabilities || []) {
            count += 1;
            const severity =
              vuln.database_specific?.severity ||
              vuln.severity?.[0]?.score ||
              "medium";
            let mapped = severity;
            const numeric = Number(severity);
            if (!Number.isNaN(numeric) && String(severity).match(/^[0-9.]+$/)) {
              if (numeric >= 9) mapped = "critical";
              else if (numeric >= 7) mapped = "high";
              else if (numeric >= 4) mapped = "medium";
              else mapped = "low";
            }
            findings.push(
              finding({
                scanner: "osv-scanner",
                category: "dependency",
                severity: mapped,
                title: `${pkg.package?.name || "package"} ${vuln.id}`,
                location: `${lock} (${pkg.package?.name}@${pkg.package?.version || "?"})`,
                evidence: `${vuln.summary || vuln.id}; aliases=${(vuln.aliases || []).join(",") || "none"}`,
                fix: `Upgrade or replace ${pkg.package?.name} to a version that is not affected by ${vuln.id}.`,
              }),
            );
          }
        }
      }
      notes.push(`osv-scanner reported ${count} vulnerability matches in ${lock}.`);
    } catch (err) {
      errors.push(`osv-scanner JSON parse failed for ${lock}: ${err.message}`);
    }
  }
}

const status = errors.length ? "failed" : "completed";
writeScannerResult(outDir, "dependencies", {
  status,
  startedAt,
  error: errors.join(" | ") || null,
  notes,
  findings,
});
process.exit(status === "failed" ? 2 : 0);
