/**
 * Cross-surface wiki/blog source gating (reuse advocate-relevance helpers).
 * Run: npx tsx --test lib/cases/__tests__/wiki-source-gating.test.ts
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  filterRelatedWikiPages,
  gateWikiSearchHits,
  issueFocusedSearchQuery,
  matterTypeFromLabel,
} from "../advocate-relevance";

const hit = (title: string, summary: string, score: number, category = "") => ({
  title,
  summary,
  score,
  category,
});

describe("matterTypeFromLabel", () => {
  test("maps taxonomy and category labels", () => {
    assert.equal(matterTypeFromLabel("employment"), "employment");
    assert.equal(matterTypeFromLabel("Work and Employment"), "employment");
    assert.equal(matterTypeFromLabel("Home and Housing"), "housing");
    assert.equal(matterTypeFromLabel("consumer_small_claims"), "consumer");
    assert.equal(matterTypeFromLabel("prison_law"), "crime");
    assert.equal(matterTypeFromLabel("general"), null);
  });
});

describe("gateWikiSearchHits — prefer none over irrelevant", () => {
  test("Qatar employment story does not keep Covid refund / house sale / Wills", () => {
    const story =
      "UK pilot signed Qatar Airways offer letter; airline withdrew recruitment citing conflict of interest";
    const hits = [
      hit("Get a cancelled flight refund from Qatar Airways during Covid", "flight refund", 95, "Consumer"),
      hit("Problems with selling your home - delayed completion", "house sale", 80, "Housing"),
      hit("Repudiatory Breach of Contract: Wills and estate", "Wills probate", 70, "Wills"),
      hit("Job offer withdrawn before start date", "employment offer withdrawn", 85, "Employment"),
    ];
    const kept = gateWikiSearchHits(hits, story, { matterType: "employment" });
    assert.deepEqual(
      kept.map((h) => h.title),
      ["Job offer withdrawn before start date"],
    );
  });

  test("housing mould / Section 21 does not keep immigration or employment pages", () => {
    const story =
      "Landlord serving Section 21 after I complained about mould. Assured shorthold tenancy England.";
    const hits = [
      hit("Spouse visa refused by Home Office", "immigration visa asylum", 90, "Immigration"),
      hit("Unfair dismissal after pregnancy", "employment tribunal", 85, "Employment"),
      hit("Section 21 eviction and disrepair complaints", "landlord mould section 21", 88, "Housing"),
      hit("Tenancy deposit protection", "deposit scheme landlord", 70, "Housing"),
    ];
    const kept = gateWikiSearchHits(hits, story, { matterType: "housing" });
    const titles = kept.map((h) => h.title);
    assert.ok(!titles.some((t) => /visa|dismissal|pregnancy/i.test(t)));
    assert.ok(titles.some((t) => /section 21|deposit|disrepair|mould/i.test(t)));
  });

  test("family co-parenting abuse does not keep landlord/tenant pages", () => {
    const story =
      "Co-parenting with abusive ex becoming impossible. Child contact and threats to turn up at my house.";
    const hits = [
      hit("Landlord and tenant deposit disputes", "tenancy deposit eviction", 92, "Housing"),
      hit("Section 21 notice after mould complaint", "housing eviction", 80, "Housing"),
      hit("Child arrangements and contact orders", "family child contact mediation", 75, "Family"),
    ];
    const kept = gateWikiSearchHits(hits, story, { matterType: "family" });
    assert.deepEqual(
      kept.map((h) => h.title),
      ["Child arrangements and contact orders"],
    );
  });

  test("issueFocusedSearchQuery puts matter terms ahead of brand tokens", () => {
    const q = issueFocusedSearchQuery(
      "Qatar Airways withdrew my job offer after Royal Air Maroc flying",
      "employment",
    );
    const head = q.split(/\s+/).slice(0, 6).join(" ").toLowerCase();
    assert.match(head, /employ/);
  });
});

describe("filterRelatedWikiPages — editorial related/siblings", () => {
  test("drops cross-domain related concepts on an employment guide", () => {
    const pages = [
      {
        id: "a",
        title: "Cancelled flight refunds during Covid",
        summary: "Airline refund rights",
        category: "Consumer",
      },
      {
        id: "b",
        title: "ACAS early conciliation before a tribunal",
        summary: "Employment dispute ACAS steps",
        category: "Employment",
      },
      {
        id: "c",
        title: "Making a will and choosing executors",
        summary: "Wills and probate",
        category: "Wills",
      },
    ];
    const kept = filterRelatedWikiPages(pages, ["Job offer withdrawn", "Employment", "recruitment"], {
      matterType: "employment",
    });
    assert.deepEqual(
      kept.map((p) => p.id),
      ["b"],
    );
  });

  test("returns empty rather than forcing an off-topic sibling", () => {
    const pages = [
      {
        id: "x",
        title: "Asylum support and Home Office housing",
        summary: "Immigration asylum",
        category: "Immigration",
      },
    ];
    const kept = filterRelatedWikiPages(pages, ["Section 21 mould landlord", "Housing"], {
      matterType: "housing",
    });
    assert.deepEqual(kept, []);
  });
});
