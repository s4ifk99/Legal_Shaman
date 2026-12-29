#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  loadConfig,
  londonDateStamp,
  redactSecrets,
  repoRoot,
  writeJson,
} from "./lib.mjs";

const root = repoRoot();
const outDir = process.env.SECURITY_REPORT_DIR;
if (!outDir) {
  console.error("SECURITY_REPORT_DIR is required");
  process.exit(2);
}

const config = loadConfig(root);
const required = ["dependencies", "secrets", "sast", "app-security", "deployed-http", "zap"];
const scanners = [];
const findings = [];

for (const name of required) {
  const file = path.join(outDir, `${name}.json`);
  if (!fs.existsSync(file)) {
    scanners.push({
      scanner: name,
      status: "failed",
      error: "Scanner result file is missing. This check did not run.",
      findings: [],
    });
    continue;
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  scanners.push(parsed);
  for (const item of parsed.findings || []) findings.push(item);
}

const incomplete = scanners.filter((s) => s.status !== "completed");
const parseWarnings = scanners.reduce((sum, s) => sum + Number(s.parseWarnings || 0), 0);
const failSeverities = new Set(config.failOnSeverities || ["critical", "high"]);
const blocking = findings.filter((f) => failSeverities.has(f.severity));
const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
for (const item of findings) counts[item.severity] = (counts[item.severity] || 0) + 1;

let result = "clean";
let exitCode = 0;
if (incomplete.length) {
  result = "incomplete";
  exitCode = 2;
} else if (blocking.length) {
  result = "failed_findings";
  exitCode = 1;
} else if (parseWarnings) {
  result = "incomplete";
  exitCode = 2;
} else if (findings.length) {
  result = "passed_with_lower_findings";
  exitCode = 0;
}

const date = londonDateStamp();
const summary = {
  date,
  generatedAt: new Date().toISOString(),
  targetUrl: config.targetUrl,
  result,
  incomplete: incomplete.map((s) => s.scanner),
  parseWarnings,
  counts,
  blockingCount: blocking.length,
  findingCount: findings.length,
  scanners: scanners.map((s) => ({
    scanner: s.scanner,
    status: s.status,
    error: s.error || null,
    findingCount: (s.findings || []).length,
    notes: s.notes || [],
  })),
  findings,
};

writeJson(path.join(outDir, "summary.json"), summary);

const lines = [];
lines.push(`# Legal Shaman daily security scan (${date})`);
lines.push("");
lines.push(`Result: **${result}**`);
lines.push("");
if (result === "incomplete") {
  lines.push("This scan is incomplete. One or more required checks failed to run. Do not treat this report as clean.");
} else if (result === "failed_findings") {
  lines.push("High or critical findings are present, so the workflow is marked failed.");
} else if (result === "passed_with_lower_findings") {
  lines.push("No high or critical findings. Lower severity findings are listed below.");
} else {
  lines.push("No findings were recorded.");
}
if (parseWarnings) {
  lines.push(`Semgrep reported ${parseWarnings} parse warnings. SAST coverage is incomplete even if findings are listed. Do not treat this report as a fully complete scan.`);
} else if (result !== "incomplete") {
  lines.push("Required checks completed.");
}
lines.push("");
lines.push(`Target URL: ${config.targetUrl}`);
lines.push(`Counts: critical=${counts.critical} high=${counts.high} medium=${counts.medium} low=${counts.low} info=${counts.info}`);
lines.push("");
lines.push("## Scanner status");
lines.push("");
lines.push("| Scanner | Status | Findings | Error |");
lines.push("|---|---|---|---|");
for (const scanner of summary.scanners) {
  lines.push(
    `| ${scanner.scanner} | ${scanner.status} | ${scanner.findingCount} | ${scanner.error ? redactSecrets(scanner.error) : ""} |`,
  );
}
lines.push("");
lines.push("## Findings");
lines.push("");
if (!findings.length) {
  lines.push(result === "incomplete" ? "No findings were collected because the scan did not finish." : "None.");
} else {
  lines.push("| Severity | Scanner | Location | Title | Evidence | Suggested fix |");
  lines.push("|---|---|---|---|---|---|");
  const order = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const sorted = [...findings].sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));
  for (const item of sorted) {
    const cells = [
      item.severity,
      item.scanner,
      item.location,
      item.title,
      item.evidence,
      item.fix,
    ].map((value) => String(redactSecrets(value)).replaceAll("|", "\\|").replaceAll("\n", " "));
    lines.push(`| ${cells.join(" | ")} |`);
  }
}
lines.push("");
lines.push("## Notes");
lines.push("");
lines.push("- Secret values are redacted from this report.");
lines.push("- This workflow does not auto-fix, commit, deploy, or run destructive tests.");
lines.push("- Source code is scanned locally on the runner and is not sent to external AI services.");
fs.writeFileSync(path.join(outDir, "summary.md"), `${lines.join("\n")}\n`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const publicLines = [
    `# Legal Shaman daily security scan (${date})`,
    "",
    `Result: **${result}**`,
    "",
    result === "incomplete"
      ? "This scan is incomplete. One or more required checks failed to run. Do not treat this report as clean."
      : result === "failed_findings"
        ? "High or critical findings are present, so the workflow is marked failed."
        : result === "passed_with_lower_findings"
          ? "No high or critical findings."
          : "No findings were recorded.",
    parseWarnings
      ? `Semgrep reported ${parseWarnings} parse warnings. SAST coverage is incomplete. Do not treat this report as a fully complete scan.`
      : result === "incomplete"
        ? ""
        : "Required checks completed.",
    "",
    `Counts: critical=${counts.critical} high=${counts.high} medium=${counts.medium} low=${counts.low} info=${counts.info}`,
    "",
    "Detailed findings stay in the encrypted workflow artifact. Secret values are redacted.",
    "",
    "| Scanner | Status | Findings |",
    "|---|---|---|",
    ...summary.scanners.map(
      (scanner) => `| ${scanner.scanner} | ${scanner.status} | ${scanner.findingCount} |`,
    ),
  ];
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${publicLines.join("\n")}\n`);
}

console.log(`Security scan result: ${result}`);
console.log(`Findings: ${findings.length}; blocking: ${blocking.length}; incomplete: ${incomplete.length}`);
process.exit(exitCode);
