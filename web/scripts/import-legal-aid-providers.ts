/**
 * Monthly import of the GOV.UK Directory of legal aid providers.
 *
 *   npm run legal-aid:import                      # DRY RUN (default): report only, no writes
 *   npm run legal-aid:import -- --apply           # upsert DB, mark dropped providers inactive, reindex Typesense
 *   npm run legal-aid:import -- --apply --skip-unchanged   # what the monthly systemd timer runs
 *
 * Flags: --apply  --skip-unchanged  --force  --skip-index  --skip-geo  --no-outreach  --write-snapshot
 *        --file <path.xlsx>  --url <https://...xlsx>  --max-inactivate-share 0.25  --json
 *
 * Needs the data-DB migration first:  npm run db:migrate:data   (never a plain `prisma migrate deploy`).
 */
import "./load-dotenv";
import { runLegalAidImport } from "../lib/legal-aid/import";

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
function value(name: string): string | undefined {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = process.argv.indexOf(`--${name}`);
  const next = process.argv[i + 1];
  return i >= 0 && next && !next.startsWith("--") ? next : undefined;
}

async function main() {
  const apply = flag("apply");
  const share = value("max-inactivate-share");
  const summary = await runLegalAidImport({
    dryRun: !apply,
    file: value("file"),
    url: value("url"),
    skipUnchanged: flag("skip-unchanged"),
    force: flag("force"),
    skipIndex: flag("skip-index"),
    skipGeo: flag("skip-geo"),
    noOutreach: flag("no-outreach"),
    writeSnapshot: flag("write-snapshot"),
    maxInactivateShare: share ? Number(share) : undefined,
  });
  const p = summary.providers;
  console.info(
    `[legal-aid] ${summary.dryRun ? "DRY RUN" : summary.status.toUpperCase()} ${summary.source.monthLabel} (${summary.source.filename}): ` +
      `${summary.rowsParsed} locations | added ${p.added}, updated ${p.updated}, reactivated ${p.reactivated}, ` +
      `inactivated ${p.inactivated}, unchanged ${p.unchanged} | active ${p.activeAfter} | ` +
      `index upserted ${summary.index.upserted}, deleted ${summary.index.deleted}`,
  );
  console.info(JSON.stringify({ event: "legal_aid_import", ...summary }, null, flag("json") ? 2 : 0));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(JSON.stringify({ event: "legal_aid_import_failed", error: e instanceof Error ? e.message : String(e) }));
    process.exit(1);
  });
