import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  finding,
  londonDateStamp,
  mapOsvSeverity,
  normalizeSeverity,
  redactSecrets,
} from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function run(cmd, args, env = {}) {
  return spawnSync(cmd, args, {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("redactSecrets removes credential-shaped values", () => {
  const token = ["super", "secret", "value"].join("");
  const bearer = ["abcd", "efgh", "ijkl", "mnop"].join("");
  const dbPass = ["hunt", "er2"].join("");
  const ghToken = ["ghp", "_", "abcd", "efgh", "ijkl", "mnop", "qrst", "uv"].join("");
  const sample = [
    `token=${token}`,
    `Authorization: Bearer ${bearer}`,
    `postgres://user:${dbPass}@localhost:5432/db`,
    ghToken,
  ].join(" ");
  const redacted = redactSecrets(sample);
  assert.equal(redacted.includes(token), false);
  assert.equal(redacted.includes(bearer), false);
  assert.equal(redacted.includes(dbPass), false);
  assert.equal(redacted.includes(ghToken), false);
  assert.match(redacted, /\[REDACTED\]/);
});

test("normalizeSeverity maps scanner labels", () => {
  assert.equal(normalizeSeverity("CRITICAL"), "critical");
  assert.equal(normalizeSeverity("error"), "high");
  assert.equal(normalizeSeverity("moderate"), "medium");
  assert.equal(normalizeSeverity("warning"), "medium");
  assert.equal(normalizeSeverity("low"), "low");
  assert.equal(normalizeSeverity("note"), "info");
});

test("mapOsvSeverity reads labels, numeric scores, and CVSS vectors", () => {
  assert.equal(mapOsvSeverity({ database_specific: { severity: "HIGH" } }, {}), "high");
  assert.equal(mapOsvSeverity({ severity: [{ score: "9.8" }] }, {}), "critical");
  assert.equal(
    mapOsvSeverity(
      { severity: [{ score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }] },
      {},
    ),
    "critical",
  );
  assert.equal(mapOsvSeverity({ id: "OSV-UNKNOWN" }, {}), "high");
});

test("finding redacts evidence and keeps location", () => {
  const item = finding({
    scanner: "gitleaks",
    severity: "critical",
    title: "secret",
    location: "web/example.ts:12",
    evidence: ["api_key=", "abcd", "1234", "efgh", "5678"].join(""),
    fix: "rotate",
  });
  assert.equal(item.location, "web/example.ts:12");
  assert.equal(item.evidence.includes(["abcd", "1234", "efgh", "5678"].join("")), false);
});

test("londonDateStamp uses Europe/London calendar date", () => {
  const stamp = londonDateStamp(new Date("2026-03-29T00:30:00Z"));
  assert.equal(stamp, "2026-03-29");
});

test("London DST gate runs the matching UTC slot and skips the other", () => {
  const gate = path.join(here, "london-schedule-gate.sh");
  const bst = run("bash", [gate], {
    GITHUB_EVENT_NAME: "schedule",
    GITHUB_EVENT_SCHEDULE: "0 1 * * *",
    TZ: "UTC",
  });
  const gmt = run("bash", [gate], {
    GITHUB_EVENT_NAME: "schedule",
    GITHUB_EVENT_SCHEDULE: "0 2 * * *",
    TZ: "UTC",
  });
  const offset = spawnSync("bash", ["-lc", "TZ=Europe/London date +%z"], {
    encoding: "utf8",
  }).stdout.trim();
  if (offset === "+0100") {
    assert.match(bst.stdout, /should_run=true/);
    assert.match(gmt.stdout, /should_run=false/);
  } else {
    assert.match(bst.stdout, /should_run=false/);
    assert.match(gmt.stdout, /should_run=true/);
  }
});

test("manual dispatch always runs the London gate", () => {
  const result = run("bash", [path.join(here, "london-schedule-gate.sh")], {
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_EVENT_SCHEDULE: "",
  });
  assert.match(result.stdout, /should_run=true/);
  assert.match(result.stdout, /manual trigger/);
});

test("aggregate-report marks missing scanners incomplete, not clean", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-agg-"));
  const result = run("node", [path.join(here, "aggregate-report.mjs")], {
    SECURITY_REPORT_DIR: dir,
  });
  assert.equal(result.status, 2);
  const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
  assert.equal(summary.result, "incomplete");
  assert.ok(summary.incomplete.includes("zap"));
  const markdown = fs.readFileSync(path.join(dir, "summary.md"), "utf8");
  assert.match(markdown, /incomplete/i);
  assert.equal(markdown.includes("Required checks completed and no findings"), false);
});

test("aggregate-report fails on high findings after all scanners complete", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-agg-"));
  for (const name of ["dependencies", "secrets", "sast", "app-security", "deployed-http", "zap"]) {
    fs.writeFileSync(
      path.join(dir, `${name}.json`),
      JSON.stringify({
        scanner: name,
        status: "completed",
        findings:
          name === "sast"
            ? [
                {
                  scanner: "semgrep",
                  severity: "high",
                  title: "example",
                  location: "web/example.ts:1",
                  evidence: "sink",
                  fix: "fix",
                },
              ]
            : [],
      }),
    );
  }
  const result = run("node", [path.join(here, "aggregate-report.mjs")], {
    SECURITY_REPORT_DIR: dir,
  });
  assert.equal(result.status, 1);
  const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
  assert.equal(summary.result, "failed_findings");
});

test("aggregate-report does not call a parse-warning scan fully complete", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-agg-"));
  for (const name of ["dependencies", "secrets", "sast", "app-security", "deployed-http", "zap"]) {
    fs.writeFileSync(
      path.join(dir, `${name}.json`),
      JSON.stringify({
        scanner: name,
        status: "completed",
        parseWarnings: name === "sast" ? 3 : 0,
        findings:
          name === "sast"
            ? [
                {
                  scanner: "semgrep",
                  severity: "high",
                  title: "example",
                  location: "web/example.ts:1",
                  evidence: "sink",
                  fix: "fix",
                },
              ]
            : [],
      }),
    );
  }
  const result = run("node", [path.join(here, "aggregate-report.mjs")], {
    SECURITY_REPORT_DIR: dir,
  });
  assert.equal(result.status, 1);
  const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
  assert.equal(summary.result, "failed_findings");
  const markdown = fs.readFileSync(path.join(dir, "summary.md"), "utf8");
  assert.match(markdown, /SAST coverage is incomplete/);
  assert.equal(markdown.includes("Required checks completed."), false);
});

test("aggregate-report treats parse warnings as incomplete when nothing is high", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-agg-"));
  for (const name of ["dependencies", "secrets", "sast", "app-security", "deployed-http", "zap"]) {
    fs.writeFileSync(
      path.join(dir, `${name}.json`),
      JSON.stringify({
        scanner: name,
        status: "completed",
        parseWarnings: name === "sast" ? 2 : 0,
        findings: [],
      }),
    );
  }
  const result = run("node", [path.join(here, "aggregate-report.mjs")], {
    SECURITY_REPORT_DIR: dir,
  });
  assert.equal(result.status, 2);
  const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
  assert.equal(summary.result, "incomplete");
});

test("encrypt-reports refuses to write plaintext when the key is missing", () => {
  const result = run("bash", [path.join(here, "encrypt-reports.sh")], {
    SECURITY_SCAN_REPORT_KEY: "",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /SECURITY_SCAN_REPORT_KEY is not set/);
});

test("parse-gitleaks writes redacted findings and never copies secret values", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-gl-"));
  const raw = path.join(dir, "gitleaks.raw.json");
  const tree = path.join(dir, "gitleaks.tree.raw.json");
  fs.writeFileSync(
    raw,
    JSON.stringify([
      {
        RuleID: "generic-api-key",
        File: path.join(root, "web/example.ts"),
        StartLine: 9,
        Commit: "abc",
        Secret: ["should", "never", "appear"].join("-"),
        Match: ["api_key=", "should", "never", "appear"].join(""),
      },
    ]),
  );
  fs.writeFileSync(tree, "[]");
  const result = run("node", [
    path.join(here, "parse-gitleaks.mjs"),
    dir,
    "2026-12-26T00:00:00Z",
    "0",
    "0",
    raw,
    tree,
  ]);
  assert.equal(result.status, 0);
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, "secrets.json"), "utf8"));
  const dumped = JSON.stringify(parsed);
  assert.equal(dumped.includes(["should", "never", "appear"].join("-")), false);
  assert.equal(parsed.findings[0].location, "web/example.ts:9");
  assert.equal(parsed.findings[0].severity, "critical");
});

test("parse-zap maps risk codes and keeps the alert URL", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-zap-"));
  const report = path.join(dir, "zap.raw.json");
  fs.writeFileSync(
    report,
    JSON.stringify({
      site: [
        {
          "@name": "https://www.legalshaman.com",
          alerts: [
            {
              alert: "Missing Anti-clickjacking Header",
              riskcode: "2",
              desc: "The header is missing",
              solution: "Set X-Frame-Options",
              instances: [{ uri: "https://www.legalshaman.com/", evidence: "" }],
            },
          ],
        },
      ],
    }),
  );
  const result = run("node", [
    path.join(here, "parse-zap.mjs"),
    dir,
    "2026-12-26T00:00:00Z",
    "2",
    "https://www.legalshaman.com",
    report,
  ]);
  assert.equal(result.status, 0);
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, "zap.json"), "utf8"));
  assert.equal(parsed.status, "completed");
  assert.equal(parsed.findings[0].severity, "medium");
  assert.equal(parsed.findings[0].location, "https://www.legalshaman.com/");
});

test("deployed cookie checks look for HttpOnly, Secure, and SameSite", () => {
  const source = fs.readFileSync(path.join(here, "scan-deployed.mjs"), "utf8");
  assert.match(source, /getSetCookie/);
  assert.match(source, /HttpOnly/);
  assert.match(source, /Secure/);
  assert.match(source, /SameSite/);
});

test("local ZAP fallback waits for a slow first start and disables auto update", () => {
  const source = fs.readFileSync(path.join(here, "zap-local-baseline.py"), "utf8");
  assert.match(source, /timeout: int = 240/);
  assert.match(source, /autoupdate.checkOnStart=false/);
  assert.match(source, /zap-daemon.log/);
});

test("target URL is pinned from repository configuration", () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, ".github/security-scan.json"), "utf8"));
  assert.equal(config.targetUrl, "https://www.legalshaman.com");
  const middleware = fs.readFileSync(path.join(root, "web/middleware.ts"), "utf8");
  assert.match(middleware, /CANONICAL_ORIGIN = "https:\/\/www\.legalshaman\.com"/);
});
