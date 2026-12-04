/**
 * Apply RESOURCE_URL_REWRITES to URL columns in the data database.
 *
 * Default is a dry run that prints row counts only (no secrets, no row dumps
 * of personal data). Pass --execute to write. Do not run --execute against
 * production from this PR; apply after a reviewed deploy if those tables
 * still hold the old URLs.
 *
 * Usage:
 *   cd web
 *   npx tsx scripts/rewrite-resource-urls-in-db.ts
 *   npx tsx scripts/rewrite-resource-urls-in-db.ts --execute
 */
import "./load-dotenv";

import Module from "node:module";

type NodeLoad = (request: string, parent: unknown, isMain: boolean) => unknown;
const nodeModule = Module as typeof Module & { _load: NodeLoad };
const load = nodeModule._load;
nodeModule._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return load(request, parent, isMain);
};

import { RESOURCE_URL_REWRITES } from "../lib/resources/url-rewrites";

const execute = process.argv.includes("--execute");

type Target = { table: string; column: string };

const TARGETS: Target[] = [
  { table: "legal_documents", column: "source_url" },
  { table: "legal_chunks", column: "source_url" },
  { table: "knowledge_claims", column: "source_url" },
  { table: "knowledge_integration_runs", column: "source_url" },
  { table: "provider_websites", column: "url" },
  { table: "firms", column: "website" },
];

async function main() {
  const { createPrismaClient } = await import("../lib/db/prisma");
  const prisma = createPrismaClient();
  const summary: Array<{ table: string; column: string; from: string; to: string; matched: number; updated: number }> = [];
  try {
    for (const { table, column } of TARGETS) {
      for (const { from, to } of RESOURCE_URL_REWRITES) {
        const variants = [from, from.replace(/\/+$/, ""), from.endsWith("/") ? from.slice(0, -1) : `${from}/`];
        const unique = [...new Set(variants)];
        const placeholders = unique.map((_, i) => `$${i + 1}`).join(", ");
        const countRows = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
          `SELECT COUNT(*)::bigint AS n FROM ${table} WHERE ${column} IN (${placeholders})`,
          ...unique,
        );
        const matched = Number(countRows[0]?.n ?? 0);
        let updated = 0;
        if (execute && matched > 0) {
          const result = await prisma.$executeRawUnsafe(
            `UPDATE ${table} SET ${column} = $${unique.length + 1} WHERE ${column} IN (${placeholders})`,
            ...unique,
            to,
          );
          updated = Number(result);
        }
        if (matched > 0 || updated > 0) {
          summary.push({ table, column, from, to, matched, updated });
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }
  console.log(
    JSON.stringify(
      { event: "rewrite_resource_urls_in_db", execute, tables: TARGETS.length, changes: summary },
      null,
      2,
    ),
  );
  if (!execute) {
    console.log("Dry run only. Re-run with --execute to apply (not against production from this PR).");
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
