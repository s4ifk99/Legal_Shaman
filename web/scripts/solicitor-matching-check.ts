/**
 * Live check of the case-results solicitor matcher against the local Typesense index + postcodes.io.
 *
 *   set -a; . /path/to/.env.local; set +a   # TYPESENSE_* only is needed
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/solicitor-matching-check.ts [out.md]
 *
 * Prints, per location × matter × (solicitor | legal aid), the top results with their labels.
 */
import { writeFileSync } from "node:fs";
import { matchSolicitorsForCase } from "@/lib/cases/match-solicitors";
import type { DisputeKind } from "@/lib/cases/dispute-context";

const LOCATIONS = ["TN1 1AA", "Tunbridge Wells", "E1", "M1", "CF10", "Llandrindod Wells", "SY22 5DT"];
const MATTERS: { label: string; kind: DisputeKind; story: string }[] = [
  { label: "family", kind: "divorce", story: "I am getting divorced and need help with child arrangements" },
  { label: "housing", kind: "housing", story: "My landlord is trying to evict me and the flat has damp" },
  { label: "employment", kind: "employment", story: "I was unfairly dismissed from my job" },
  { label: "immigration", kind: "general", story: "I need an immigration solicitor for my visa application" },
  { label: "debt", kind: "debt", story: "I have debt and a creditor has sent a county court claim" },
];

async function main() {
  const out: string[] = [];
  const only = process.env.ONLY_LEGAL_AID === "1" ? [true] : process.env.SKIP_LEGAL_AID === "1" ? [false] : [false, true];
  for (const legalAidOnly of only) {
    out.push(`\n## ${legalAidOnly ? "Legal aid only" : "Solicitors"}\n`);
    for (const loc of LOCATIONS) {
      for (const m of MATTERS) {
        const t0 = Date.now();
        const r = await matchSolicitorsForCase({
          kind: m.kind,
          story: m.story,
          mode: "local",
          locationHint: loc,
          legalAidOnly,
        });
        out.push(`### ${loc} · ${m.label} (${Date.now() - t0} ms)`);
        if (r.locationNotice) out.push(`> ${r.locationNotice}`);
        if (!r.solicitors.length) out.push(`- (none: ${r.emptyReason})`);
        for (const s of r.solicitors) {
          out.push(`- ${s.name} | ${s.postcode || s.city || ""} | ${s.blurb}`);
        }
        out.push("");
      }
    }
  }
  const text = out.join("\n");
  const file = process.argv[2];
  if (file) writeFileSync(file, text);
  else console.log(text);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
