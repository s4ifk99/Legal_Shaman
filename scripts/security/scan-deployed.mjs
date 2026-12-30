#!/usr/bin/env node
import { finding, loadConfig, writeScannerResult } from "./lib.mjs";

const outDir = process.env.SECURITY_REPORT_DIR;
if (!outDir) {
  console.error("SECURITY_REPORT_DIR is required");
  process.exit(2);
}

const startedAt = new Date().toISOString();
const config = loadConfig();
const target = (process.env.SECURITY_SCAN_TARGET_URL || config.targetUrl || "").replace(/\/$/, "");
const findings = [];
const notes = [];
const errors = [];

if (!target) {
  writeScannerResult(outDir, "deployed-http", {
    status: "failed",
    startedAt,
    error: "Target URL could not be determined from repository configuration.",
    findings: [],
  });
  process.exit(2);
}

async function probe(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      method: opts.method || "GET",
      redirect: "manual",
      headers: { "user-agent": "LegalShaman-SecurityScan/1.0" },
      signal: controller.signal,
    });
    const headers = {};
    res.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const setCookie =
      typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    return { ok: true, status: res.status, headers, setCookie, url };
  } catch (err) {
    return { ok: false, error: err.message, url };
  } finally {
    clearTimeout(timer);
  }
}

const home = await probe(target);
if (!home.ok) {
  errors.push(`Homepage probe failed for ${target}: ${home.error}`);
} else {
  notes.push(`Homepage ${target} returned HTTP ${home.status}.`);
  const required = [
    ["strict-transport-security", "medium", "Enable HSTS on the production host."],
    ["content-security-policy", "medium", "Add a Content-Security-Policy that blocks unexpected script origins."],
    ["x-content-type-options", "low", "Send X-Content-Type-Options: nosniff."],
    ["referrer-policy", "low", "Send a strict Referrer-Policy."],
    ["x-frame-options", "medium", "Send X-Frame-Options or CSP frame-ancestors to reduce clickjacking risk."],
  ];
  for (const [header, severity, fix] of required) {
    if (!home.headers[header] && !(header === "x-frame-options" && home.headers["content-security-policy"]?.includes("frame-ancestors"))) {
      findings.push(
        finding({
          scanner: "deployed-http",
          category: "insecure-configuration",
          severity,
          title: `Missing ${header} on production homepage`,
          location: target,
          evidence: `HTTP ${home.status}; header ${header} was not present.`,
          fix,
        }),
      );
    }
  }
  if (home.headers["x-powered-by"]) {
    findings.push(
      finding({
        scanner: "deployed-http",
        category: "insecure-configuration",
        severity: "low",
        title: "X-Powered-By header is exposed",
        location: target,
        evidence: `x-powered-by=${home.headers["x-powered-by"]}`,
        fix: "Set poweredByHeader: false in next.config.mjs.",
      }),
    );
  }
  for (const cookie of home.setCookie || []) {
    const name = String(cookie).split("=")[0] || "cookie";
    const lower = String(cookie).toLowerCase();
    if (!lower.includes("httponly")) {
      findings.push(
        finding({
          scanner: "deployed-http",
          category: "insecure-configuration",
          severity: "medium",
          title: `Cookie ${name} is missing HttpOnly`,
          location: target,
          evidence: `Set-Cookie for ${name} did not include HttpOnly.`,
          fix: "Mark session and auth cookies HttpOnly so browser scripts cannot read them.",
        }),
      );
    }
    if (!lower.includes("secure")) {
      findings.push(
        finding({
          scanner: "deployed-http",
          category: "insecure-configuration",
          severity: "medium",
          title: `Cookie ${name} is missing Secure`,
          location: target,
          evidence: `Set-Cookie for ${name} did not include Secure.`,
          fix: "Mark cookies Secure so they are sent only over HTTPS.",
        }),
      );
    }
    if (!lower.includes("samesite")) {
      findings.push(
        finding({
          scanner: "deployed-http",
          category: "insecure-configuration",
          severity: "low",
          title: `Cookie ${name} is missing SameSite`,
          location: target,
          evidence: `Set-Cookie for ${name} did not include SameSite.`,
          fix: "Set SameSite=Lax or Strict on session cookies.",
        }),
      );
    }
  }
}

const adminUsers = await probe(`${target}/api/admin/users`);
if (!adminUsers.ok) {
  errors.push(`Admin API probe failed: ${adminUsers.error}`);
} else if (![401, 403, 503].includes(adminUsers.status)) {
  findings.push(
    finding({
      scanner: "deployed-http",
      category: "authorisation",
      severity: "critical",
      title: "Unauthenticated admin users API did not deny access",
      location: `${target}/api/admin/users`,
      evidence: `HTTP ${adminUsers.status} without credentials.`,
      fix: "Require ADMIN_SECRET or an admin session for /api/admin/users and confirm production fails closed.",
    }),
  );
} else {
  notes.push(`/api/admin/users denied unauthenticated access with HTTP ${adminUsers.status}.`);
}

const adminPage = await probe(`${target}/admin`);
if (!adminPage.ok) {
  errors.push(`Admin page probe failed: ${adminPage.error}`);
} else if (![302, 303, 307, 308, 401, 403, 503].includes(adminPage.status) && adminPage.status !== 200) {
  notes.push(`/admin returned HTTP ${adminPage.status}.`);
} else if (adminPage.status === 200) {
  findings.push(
    finding({
      scanner: "deployed-http",
      category: "authentication",
      severity: "high",
      title: "Admin page returned 200 without a login redirect",
      location: `${target}/admin`,
      evidence: "Unauthenticated GET /admin returned HTTP 200.",
      fix: "Redirect unauthenticated admin page requests to /admin/login.",
    }),
  );
} else {
  notes.push(`/admin unauthenticated response HTTP ${adminPage.status}.`);
}

const session = await probe(`${target}/api/auth/session`);
if (session.ok) {
  notes.push(`/api/auth/session returned HTTP ${session.status}.`);
}

writeScannerResult(outDir, "deployed-http", {
  status: errors.length ? "failed" : "completed",
  startedAt,
  error: errors.join(" | ") || null,
  notes: [
    "Unauthenticated GET probes only. No login attempts, payloads, or state-changing requests were sent.",
    ...notes,
  ],
  findings,
});
process.exit(errors.length ? 2 : 0);
