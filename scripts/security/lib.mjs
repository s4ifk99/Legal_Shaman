import fs from "node:fs";
import path from "node:path";

export const SEVERITIES = ["critical", "high", "medium", "low", "info"];

export function repoRoot() {
  return path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
}

export function loadConfig(root = repoRoot()) {
  const configPath = path.join(root, ".github/security-scan.json");
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

export function londonDateStamp(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function writeJson(file, data) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

const SECRET_PATTERNS = [
  /\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}\b/g,
  /\bsk-or-[A-Za-z0-9_-]{8,}\b/g,
  /\bsk-[A-Za-z0-9]{16,}\b/g,
  /\bre_[A-Za-z0-9]{8,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bhf_[A-Za-z0-9]{16,}\b/g,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /(?:api[_-]?key|secret|token|password|authorization)\s*[:=]\s*['"]?[^\s'"]{8,}/gi,
  /Bearer\s+[A-Za-z0-9._\-+=\/]{8,}/gi,
  /postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@/gi,
];

export function redactSecrets(value) {
  if (value == null) return value;
  let text = String(value);
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, "[REDACTED]");
  }
  return text;
}

export function normalizeSeverity(raw) {
  const value = String(raw || "info").trim().toLowerCase();
  if (["critical", "crit"].includes(value)) return "critical";
  if (["high", "error"].includes(value)) return "high";
  if (["medium", "moderate", "warning", "warn"].includes(value)) return "medium";
  if (["low"].includes(value)) return "low";
  return "info";
}

function roundUp1(value) {
  return Math.ceil(value * 10) / 10;
}

function cvss3BaseScore(vector) {
  const metrics = {};
  for (const part of String(vector).split("/")) {
    const [key, val] = part.split(":");
    if (key && val) metrics[key] = val;
  }
  const av = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[metrics.AV];
  const ac = { L: 0.77, H: 0.44 }[metrics.AC];
  const ui = { N: 0.85, R: 0.62 }[metrics.UI];
  const cia = { H: 0.56, L: 0.22, N: 0 }[metrics.C];
  const ii = { H: 0.56, L: 0.22, N: 0 }[metrics.I];
  const ai = { H: 0.56, L: 0.22, N: 0 }[metrics.A];
  if ([av, ac, ui, cia, ii, ai].some((item) => item == null) || !metrics.S || !metrics.PR) {
    return null;
  }
  const scopeChanged = metrics.S === "C";
  const prTable = scopeChanged
    ? { N: 0.85, L: 0.68, H: 0.5 }
    : { N: 0.85, L: 0.62, H: 0.27 };
  const pr = prTable[metrics.PR];
  if (pr == null) return null;
  const iss = 1 - (1 - cia) * (1 - ii) * (1 - ai);
  const impact = scopeChanged
    ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15
    : 6.42 * iss;
  const exploitability = 8.22 * av * ac * pr * ui;
  if (impact <= 0) return 0;
  const raw = scopeChanged
    ? Math.min(1.08 * (impact + exploitability), 10)
    : Math.min(impact + exploitability, 10);
  return roundUp1(raw);
}

function severityFromCvssScore(score) {
  if (score >= 9) return "critical";
  if (score >= 7) return "high";
  if (score >= 4) return "medium";
  if (score > 0) return "low";
  return "info";
}

export function mapOsvSeverity(vuln, pkg) {
  const candidates = [
    vuln?.database_specific?.severity,
    pkg?.groups?.find((group) => (group.ids || []).includes(vuln?.id))?.max_severity,
    ...(Array.isArray(vuln?.severity) ? vuln.severity.map((item) => item?.score) : []),
  ].filter((value) => value != null && String(value).trim() !== "");

  for (const candidate of candidates) {
    const text = String(candidate).trim();
    const labelled = text.toLowerCase();
    if (["critical", "crit", "high", "medium", "moderate", "low"].includes(labelled)) {
      return normalizeSeverity(labelled);
    }
    if (/^[0-9]+(\.[0-9]+)?$/.test(text)) {
      return severityFromCvssScore(Number(text));
    }
    if (/^CVSS:3\.[01]\//i.test(text)) {
      const score = cvss3BaseScore(text);
      if (score != null) return severityFromCvssScore(score);
    }
  }
  // Unknown advisory severity should not be treated as informational.
  return "high";
}

export function finding({
  scanner,
  severity,
  title,
  location,
  evidence,
  fix,
  category,
  id,
}) {
  return {
    id: id || `${scanner}:${title}:${location}`.slice(0, 180),
    scanner,
    category: category || "general",
    severity: normalizeSeverity(severity),
    title,
    location: location || "unknown",
    evidence: redactSecrets(evidence || ""),
    fix: fix || "Review the finding and apply the vendor or project guidance.",
  };
}

export function writeScannerResult(outDir, name, result) {
  writeJson(path.join(outDir, `${name}.json`), {
    scanner: name,
    status: result.status,
    startedAt: result.startedAt,
    finishedAt: result.finishedAt || new Date().toISOString(),
    error: result.error ? redactSecrets(result.error) : null,
    notes: result.notes || [],
    parseWarnings: result.parseWarnings || 0,
    findings: (result.findings || []).map((item) => ({
      ...item,
      evidence: redactSecrets(item.evidence),
      title: redactSecrets(item.title),
    })),
  });
}
