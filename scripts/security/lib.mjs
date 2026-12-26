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
