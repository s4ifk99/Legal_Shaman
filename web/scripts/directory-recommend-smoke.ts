/**
 * Smoke the real recommendation path (directory match + index) for Ask the Shaman stories.
 * Usage: npx tsx --conditions=react-server scripts/directory-recommend-smoke.ts
 */
import { understandMatter } from "../lib/cases/understand-matter";
import { freeServicesForKind } from "../lib/cases/free-services";
import { recommendServicesForMatter } from "../lib/cases/recommend-services";

const STORIES = [
  "Landlod wont fix my front door",
  "bailifs keep calling about my credit card, cant sleep",
  "boss sacked me after i asked about overtime pay",
  "uc sanction for missing appointment, what do i do",
  "ex wont let me see the kids this weekend",
  "home office refused my visa renewal and i am scared of removal",
  "ive been refused pip and the letter says i scored 0 points",
  "bailiffs came and clamped my car over a parking fine i never got",
  "neighbour keeps blocking my drive with his van every night",
];

async function main() {
  for (const story of STORIES) {
    const u = understandMatter(story);
    const sync = freeServicesForKind(u.disputeKind, story, "england");
    const rec = await recommendServicesForMatter({
      kind: u.disputeKind,
      story,
      nation: "england",
    });
    console.log("\n===", JSON.stringify(story));
    console.log(
      "understood:",
      u.disputeKind,
      "/",
      u.caseArea,
      "goal:",
      u.goal.slice(0, 80),
    );
    console.log("freeServicesForKind:", sync.map((s) => s.name).join(" · ") || "(none)");
    console.log(
      "recommendServices:",
      rec.source,
      "→",
      rec.services.map((s) => s.name).join(" · ") || "(none)",
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
