/** Run with: npx tsx --test lib/cases/__tests__/advocate-relevance.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import { filterRelevantHits, caseAnchorStems } from "../advocate-relevance";

const hit = (title: string, summary: string, score: number, category = "") => ({ title, summary, score, category });

describe("advocate source relevance", () => {
  const solicitorCtx = [
    "Thanks. It's a conveyancing firm in Tunbridge Wells. They quoted £1,500 plus VAT but billed £2,900 with extra disbursements I never agreed.",
    "general",
    "solicitor overcharged and won't respond to complaints",
  ];

  test("drops off-topic pages for a solicitor complaint", () => {
    const hits = [
      hit("Private parking charge for a car I never parked", "Appeal a parking charge notice", 60),
      hit("Ways to get a refund from Holiday Extras", "Airport parking and holiday refunds", 58),
      hit("Energy supplier took the wrong direct debit", "Energy supplier billing errors", 55),
    ];
    assert.deepStrictEqual(filterRelevantHits(hits, solicitorCtx), []);
  });

  test("keeps genuinely relevant solicitor-complaint pages", () => {
    const good = hit(
      "Complaints about the service you receive from a solicitor",
      "How to complain to your solicitor, then the Legal Ombudsman about overcharging and poor service",
      70,
    );
    const out = filterRelevantHits([good, hit("Private parking charge", "parking", 40)], solicitorCtx);
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0]!.title, good.title);
  });

  test("keeps deposit pages for a deposit case", () => {
    const ctx = ["My landlord still hasn't returned my £1,200 deposit after my 12-month tenancy in Tunbridge Wells", "housing"];
    const hits = [
      hit("Check if your landlord has to protect your deposit", "Tenancy deposit protection rules for landlords", 90, "Home and Housing"),
      hit("Tenancy deposit protection", "Deposit protection schemes", 80, "Home and Housing"),
      hit("Car finance complaint", "finance", 30),
    ];
    const out = filterRelevantHits(hits, ctx);
    assert.deepStrictEqual(out.map((h) => h.title), [
      "Check if your landlord has to protect your deposit",
      "Tenancy deposit protection",
    ]);
  });

  test("returns [] when there are no distinctive case terms", () => {
    assert.deepStrictEqual(filterRelevantHits([hit("Anything", "x", 99)], ["help me please", "general"]), []);
  });

  test("matches on word starts, not substrings (firm vs confirm, complaints vs completed)", () => {
    const h = hit("Confirm your completed purchase", "You can confirm that the sale is complete", 90);
    assert.deepStrictEqual(
      filterRelevantHits([h], ["my solicitor firm overcharged me and ignored my complaints"]),
      [],
    );
  });

  test("requires a case term in the page title, not only the summary", () => {
    const h = hit("Energy debt for an address I never lived at", "Invoice dispute with a solicitor over overcharged fees", 90);
    assert.deepStrictEqual(
      filterRelevantHits([h], ["my solicitor overcharged me, invoice attached"]),
      [],
    );
  });

  test("generic words are not anchors", () => {
    const stems = caseAnchorStems(["I want my money back, refund please"]);
    assert.deepStrictEqual(stems, []);
  });

  test("employment matter drops Qatar flight-refund and house-sale pages", () => {
    const ctx = [
      "Pilot signed Qatar Airways offer letter then temporary flying; airline withdrew recruitment citing section 13",
      "employment",
    ];
    const hits = [
      hit("Get a cancelled flight refund from Qatar Airways during Covid", "flight refund", 90, "Consumer"),
      hit("Problems with selling your home - delayed completion", "house sale", 70, "Housing"),
      hit("Job offer withdrawn before start date", "employment offer withdrawn", 80, "Employment"),
    ];
    const out = filterRelevantHits(hits, ctx, { matterType: "employment" });
    assert.deepStrictEqual(
      out.map((h) => h.title),
      ["Job offer withdrawn before start date"],
    );
  });
});
