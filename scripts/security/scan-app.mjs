#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { finding, repoRoot, writeScannerResult } from "./lib.mjs";

const root = repoRoot();
const outDir = process.env.SECURITY_REPORT_DIR;
if (!outDir) {
  console.error("SECURITY_REPORT_DIR is required");
  process.exit(2);
}

const startedAt = new Date().toISOString();
const findings = [];
const notes = [];

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "security-reports",
  ".security-scan-bin",
  "data",
]);

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function rel(file) {
  return path.relative(root, file).replaceAll("\\", "/");
}

function read(file) {
  return fs.readFileSync(file, "utf8");
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

const sourceFiles = walk(path.join(root, "web")).filter((file) =>
  /\.(ts|tsx|js|jsx|mjs)$/.test(file),
);

function add(item) {
  findings.push(finding(item));
}

// Authentication and authorisation: admin APIs must call requireAdminApiRequest.
const adminApiDir = path.join(root, "web/app/api/admin");
for (const file of walk(adminApiDir).filter((f) => f.endsWith("route.ts"))) {
  const text = read(file);
  const relative = rel(file);
  if (relative.endsWith("/session/route.ts")) {
    notes.push("Admin session route is the login endpoint and is intentionally reachable.");
    continue;
  }
  if (!text.includes("requireAdminApiRequest")) {
    add({
      scanner: "app-security",
      category: "authorisation",
      severity: "critical",
      title: "Admin API route missing requireAdminApiRequest",
      location: `${relative}:1`,
      evidence: "Route file does not call requireAdminApiRequest.",
      fix: "Call requireAdminApiRequest at the start of every admin handler and return 401/503 when it denies access.",
    });
  }
}

const middleware = path.join(root, "web/middleware.ts");
if (fs.existsSync(middleware)) {
  const text = read(middleware);
  if (!text.includes("/api/admin") || !text.includes("ADMIN_SECRET")) {
    add({
      scanner: "app-security",
      category: "authentication",
      severity: "high",
      title: "Admin middleware gate looks incomplete",
      location: "web/middleware.ts:1",
      evidence: "middleware.ts should gate /admin and /api/admin and fail closed when ADMIN_SECRET is missing in production.",
      fix: "Keep the production ADMIN_SECRET fail-closed check and session/header verification in middleware.",
    });
  }
} else {
  add({
    scanner: "app-security",
    category: "authentication",
    severity: "high",
    title: "Next.js middleware is missing",
    location: "web/middleware.ts",
    evidence: "No middleware.ts found to enforce admin authentication.",
    fix: "Restore middleware that protects admin pages and APIs.",
  });
}

const sensitiveUserRoutes = [
  "web/app/api/cases/mine/route.ts",
  "web/app/api/cases/route.ts",
  "web/app/api/cases/[id]/route.ts",
  "web/app/api/bookmarks/route.ts",
  "web/app/api/billing/status/route.ts",
  "web/app/api/provider-notes/route.ts",
];
for (const relative of sensitiveUserRoutes) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) continue;
  const text = read(file);
  if (!text.includes("getCurrentUser")) {
    add({
      scanner: "app-security",
      category: "authentication",
      severity: "high",
      title: "User-data route does not check the current session",
      location: `${relative}:1`,
      evidence: "Expected getCurrentUser() before reading or writing user-owned records.",
      fix: "Require a signed-in user and scope database queries to that user id.",
    });
  }
  if (relative.includes("/cases/") && text.includes("consumerCase") && !text.includes("userId")) {
    add({
      scanner: "app-security",
      category: "authorisation",
      severity: "high",
      title: "Case query may not be scoped to the signed-in user",
      location: `${relative}:1`,
      evidence: "consumerCase access found without an obvious userId constraint.",
      fix: "Always include userId: user.id in case lookups and updates.",
    });
  }
}

for (const file of sourceFiles) {
  const text = read(file);
  const relative = rel(file);

  const publicSecret = text.matchAll(
    /NEXT_PUBLIC_[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY)[A-Z0-9_]*/g,
  );
  for (const match of publicSecret) {
    if (match[0] === "NEXT_PUBLIC_TURNSTILE_SITE_KEY") continue;
    add({
      scanner: "app-security",
      category: "exposed-api-keys",
      severity: "high",
      title: `Client-exposed environment variable ${match[0]}`,
      location: `${relative}:${lineOf(text, match.index)}`,
      evidence: match[0],
      fix: "Move secrets to server-only environment variables. NEXT_PUBLIC_ values are bundled into the browser.",
    });
  }

  const htmlSink = text.matchAll(/dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\(/g);
  for (const match of htmlSink) {
    add({
      scanner: "app-security",
      category: "xss",
      severity: relative.includes("/dev/") ? "medium" : "medium",
      title: "HTML injection sink",
      location: `${relative}:${lineOf(text, match.index)}`,
      evidence: match[0],
      fix: "Prefer React text rendering. If HTML is required, sanitise with a vetted allowlist and never pass unsanitised user input.",
    });
  }

  const rawSql = text.matchAll(/\$(query|execute)RawUnsafe\(\s*`[^`]*\$\{/g);
  for (const match of rawSql) {
    add({
      scanner: "app-security",
      category: "injection",
      severity: "high",
      title: "Interpolated raw SQL",
      location: `${relative}:${lineOf(text, match.index)}`,
      evidence: match[0].slice(0, 120),
      fix: "Use Prisma tagged templates or bound parameters. Do not interpolate untrusted values into SQL.",
    });
  }

  if (
    /passwordHash/.test(text) &&
    relative.includes("/app/api/") &&
    /NextResponse\.json\([\s\S]*passwordHash/.test(text)
  ) {
    add({
      scanner: "app-security",
      category: "sensitive-user-data",
      severity: "high",
      title: "API route may return passwordHash",
      location: `${relative}:1`,
      evidence: "passwordHash appears in a JSON response path.",
      fix: "Keep password hashes server-side and omit them from JSON responses.",
    });
  }

  if (/timingSafeEqual|timingSafe/.test(text) === false && /password !== secret|header === secret|provided !== expected/.test(text)) {
    const idx = text.search(/password !== secret|header === secret|provided !== expected/);
    add({
      scanner: "app-security",
      category: "authentication",
      severity: "medium",
      title: "Secret comparison is not timing-safe",
      location: `${relative}:${lineOf(text, idx)}`,
      evidence: "Direct string comparison of an admin or bearer secret.",
      fix: "Compare secrets with crypto.timingSafeEqual after hashing both values to a fixed length.",
    });
  }
}

const nextConfig = path.join(root, "web/next.config.mjs");
if (fs.existsSync(nextConfig)) {
  const text = read(nextConfig);
  if (!/headers\s*\(/.test(text) && !/Content-Security-Policy/.test(text)) {
    add({
      scanner: "app-security",
      category: "insecure-configuration",
      severity: "medium",
      title: "Next.js config does not set security headers",
      location: "web/next.config.mjs:1",
      evidence: "No headers() block or Content-Security-Policy found.",
      fix: "Add HSTS, CSP, X-Content-Type-Options, Referrer-Policy, and frame protections in next.config.mjs or the CDN.",
    });
  }
  if (/ignoreBuildErrors:\s*true/.test(text)) {
    add({
      scanner: "app-security",
      category: "insecure-configuration",
      severity: "medium",
      title: "TypeScript build errors are ignored",
      location: `web/next.config.mjs:${lineOf(text, text.indexOf("ignoreBuildErrors"))}`,
      evidence: "typescript.ignoreBuildErrors is true.",
      fix: "Turn ignoreBuildErrors off so auth and validation regressions fail the production build.",
    });
  }
}

const resetTs = path.join(root, "web/lib/auth/password-reset.ts");
if (fs.existsSync(resetTs)) {
  const text = read(resetTs);
  const idx = text.search(/console\.(log|info|debug|warn|error)\([^)]*reset URL/i);
  if (idx >= 0) {
    add({
      scanner: "app-security",
      category: "sensitive-user-data",
      severity: "high",
      title: "Password reset URL is written to logs",
      location: `web/lib/auth/password-reset.ts:${lineOf(text, idx)}`,
      evidence: "A reset URL containing a token is logged when email delivery is not configured.",
      fix: "Do not log reset tokens or URLs. Fail closed or send mail through the configured provider.",
    });
  }
}

const evalWorkflow = path.join(root, ".github/workflows/legal-knowledge-eval.yml");
if (fs.existsSync(evalWorkflow)) {
  const text = read(evalWorkflow);
  const idx = text.indexOf("${{ github.event.inputs.tier }}");
  if (idx >= 0) {
    add({
      scanner: "app-security",
      category: "injection",
      severity: "high",
      title: "Workflow input is interpolated into a shell script",
      location: `.github/workflows/legal-knowledge-eval.yml:${lineOf(text, idx)}`,
      evidence: "github.event.inputs.tier is expanded directly in a run block.",
      fix: "Pass the input through an environment variable and reference \"$TIER\" in the shell script.",
    });
  }
}

const authTs = path.join(root, "web/lib/admin/auth.ts");
if (fs.existsSync(authTs)) {
  const text = read(authTs);
  if (text.includes("isAdminDevUnprotected") && text.includes("return null")) {
    add({
      scanner: "app-security",
      category: "authentication",
      severity: "low",
      title: "Admin APIs can be open when ADMIN_SECRET is unset outside production",
      location: "web/lib/admin/auth.ts:1",
      evidence: "requireAdminApiRequest returns null when no secret is configured.",
      fix: "Keep production fail-closed behaviour and never deploy with NODE_ENV other than production on a public host.",
    });
  }
}

writeScannerResult(outDir, "app-security", {
  status: "completed",
  startedAt,
  notes: [
    "Static checks covered authentication, authorisation, exposed API keys, injection, XSS, insecure configuration, and sensitive user-data exposure.",
    ...notes,
  ],
  findings,
});
