/**
 * Dump what the site now surfaces from the Pro Bono guides, in the same shape as the
 * 4 Dec 2026 audit's site_inventory.json, so the audit's coverage matcher can be re-run.
 *   npx tsx scripts/probono-guides/dump-surfaces.ts > /tmp/probono-surfaces.json
 */
import signpostingResources from "../../data/signposting-resources.json";
import { mergeGuideResourcesIntoSignposting } from "../../lib/probono/signposting-merge";
import { getAllSubcategories } from "../../lib/data";
import { getGuideListingsForCategory } from "../../lib/probono/category-listings";
import { allGuideServices } from "../../lib/cases/pro-bono-guide-knowledge";

type Rec = { name: string; url: string; phone: string; src: string; section?: string };
const out: Record<string, Rec[]> = {
  "free:signposting": [],
  "free:category-listings": [],
  "results:guide-services": [],
};
for (const s of mergeGuideResourcesIntoSignposting(signpostingResources.sections)) {
  for (const r of s.resources) {
    out["free:signposting"].push({ name: r.name, url: r.url ?? "", phone: r.phone ?? "", src: "signposting (merged)", section: s.title });
  }
}
for (const c of getAllSubcategories()) {
  for (const l of getGuideListingsForCategory(c.slug)) {
    out["free:category-listings"].push({ name: l.businessName, url: l.website ?? "", phone: l.phone, src: `category:${c.slug}` });
  }
}
for (const s of allGuideServices()) {
  out["results:guide-services"].push({ name: s.name, url: s.url ?? "", phone: s.phone ?? "", src: "guide-services", section: s.nations.join(",") });
}
process.stdout.write(JSON.stringify(out));
