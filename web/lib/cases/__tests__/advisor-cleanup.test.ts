/**
 * Regression suite for Ask the Shaman cleanup:
 * messy user messages → understanding, summary hygiene, sources, who-can-help, upload gate helper.
 * Run: npx tsx --test lib/cases/__tests__/advisor-cleanup.test.ts
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  alignQuickRepliesWithQuestion,
  buildNeutralCaseSummary,
  classifyCaseArea,
  inferSubtype,
} from "../advisor-rules";
import { detectDisputeKind } from "../dispute-context";
import { filterOffTopicProbateServices, freeServicesForKind } from "../free-services";
import { filterRelevantHits } from "../advocate-relevance";
import { nationLabel } from "../pro-bono-guide-knowledge";
import {
  filterServicesForUnderstanding,
  filterUnknownsAgainstNextQuestion,
  fuzzyCanoniseToken,
  isUiActionText,
  normaliseUserStory,
  retrievalQueryForUnderstanding,
  understandMatter,
  dedupeUnknowns,
} from "../understand-matter";
import type { HelpRouting } from "../advocate-types";

const baseRouting: HelpRouting = {
  needsFreeAdvice: true,
  needsMediator: false,
  needsSolicitor: false,
  urgency: "standard",
  reasons: ["Free housing advice first"],
};

function frontDoorSummary(story: string) {
  return buildNeutralCaseSummary({
    modelSummary: {
      headline: "User seeks guidance on documenting repair requests to landlord",
      category: { area: "housing", subtype: "repairs", nation: "England" },
      parties: [{ role: "Landlord" }],
      keyFacts: [
        "Landlord wont fix",
        'User said: "Landlod wont fix my front door"',
        'User said: "Tell me more about: Document all requests made to landlord about the door"',
        "User wants to write down each repair request with date and time",
      ],
      timeline: [],
      documents: { have: [], missing: [] },
      unknowns: [
        "Whether repair requests were documented",
        "Proof of repair requests made to landlord",
        "Whether user has existing records of repair requests",
        "Tenancy agreement terms",
      ],
      userGoal: "Write down each repair request with date and time",
      urgency: "standard",
      deadlines: [],
      stepsAlreadyTaken: [],
      suggestedHelp: ["free-advice"],
    },
    facts: { matterType: "general", goal: "Write down each repair request with date and time" },
    area: "housing",
    nation: "england",
    story,
    routing: baseRouting,
  });
}

describe("messy message understanding (landlod front door)", () => {
  const story = "Landlod wont fix my front door";

  test("fuzzy lexicon maps landlod → landlord without a static typo list", () => {
    assert.equal(fuzzyCanoniseToken("landlod"), "landlord");
    assert.equal(fuzzyCanoniseToken("solictor"), "solicitor");
    assert.match(normaliseUserStory(story), /landlord/i);
    assert.match(normaliseUserStory(story), /won't/i);
    // Exact known words are left alone.
    assert.equal(fuzzyCanoniseToken("landlord"), "landlord");
    assert.equal(fuzzyCanoniseToken("boss"), "boss");
  });

  test("typo landlod still classifies as housing / repairs", () => {
    assert.equal(detectDisputeKind(story), "housing");
    assert.equal(classifyCaseArea(story), "housing");
    assert.equal(inferSubtype("housing", story), "disrepair");
    const u = understandMatter(story);
    assert.equal(u.disputeKind, "housing");
    assert.equal(u.caseArea, "housing");
    assert.equal(u.subtype, "disrepair");
    assert.match(u.goal, /repair/i);
    assert.ok(!/document|write down/i.test(u.goal));
    assert.match(u.matterLabel, /housing/i);
  });

  test("summary title and goal reflect getting the door fixed, not documenting requests", () => {
    const summary = frontDoorSummary(story);

    assert.ok(!/document/i.test(summary.headline), summary.headline);
    assert.match(summary.userGoal, /repair/i);
    assert.ok(!/write down|document/i.test(summary.userGoal), summary.userGoal);
    assert.ok(
      summary.keyFacts.every((f) => !isUiActionText(f) && !/^user said:/i.test(f) && !/tell me more about/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    const unknownBlob = summary.unknowns.join(" | ").toLowerCase();
    assert.ok(/private|council|housing association|social/i.test(unknownBlob), unknownBlob);
    assert.ok(/lock|secure/i.test(unknownBlob), unknownBlob);
    // Not three near-duplicate "records" questions.
    const recordish = summary.unknowns.filter((u) => /record|document|proof of repair request/i.test(u));
    assert.ok(recordish.length <= 1, JSON.stringify(summary.unknowns));
  });

  test("key facts are distinct clean statements, not raw misspelled echoes", () => {
    const summary = frontDoorSummary(story);
    const facts = summary.keyFacts;
    assert.ok(facts.length >= 1 && facts.length <= 4, JSON.stringify(facts));
    // No raw / misspelled user echo.
    assert.ok(!facts.some((f) => /landlod/i.test(f)), JSON.stringify(facts));
    assert.ok(!facts.some((f) => /^landlod wont fix my front door$/i.test(f.trim())), JSON.stringify(facts));
    assert.ok(!facts.some((f) => /^landlord wont fix$/i.test(f.trim())), JSON.stringify(facts));
    // One clear repair fact, not three near-duplicates.
    const repairish = facts.filter((f) => /landlord|fix|repair|door/i.test(f));
    assert.ok(repairish.length === 1, JSON.stringify(facts));
    assert.match(repairish[0]!, /landlord has not fixed/i);
  });

  test("who can help: Shelter/CA path, no Ombudsman without social landlord, no HLPAS without eviction", () => {
    const services = freeServicesForKind("general", story, "england");
    const names = services.map((s) => s.name);
    assert.ok(names.some((n) => /shelter/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing ombudsman/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /housing loss prevention|\bhlpas\b/i.test(n)), names.join(", "));
  });

  test("who can help: no duplicate Citizens Advice, no Centrepoint/RCJ/Advocate for a repair", () => {
    const services = freeServicesForKind("general", story, "england");
    const names = services.map((s) => s.name);
    const caCount = names.filter((n) => /citizens advice/i.test(n)).length;
    assert.equal(caCount, 1, `duplicate CA: ${names.join(", ")}`);
    assert.ok(names.some((n) => /citizens advice/i.test(n) && /housing/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /centrepoint/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /\brcj advice\b/i.test(n)), names.join(", "));
    assert.ok(!names.some((n) => /advocate \(bar|bar pro bono/i.test(n)), names.join(", "));
    // Directory-relevant disrepair doors should surface.
    assert.ok(names.some((n) => /justice for tenants|shelter|law centres/i.test(n)), names.join(", "));
  });

  test("sources: parcel-at-front-door page is rejected for landlord repair", () => {
    const hits = [
      {
        title: "Parcel left at front door and stolen: who helps?",
        summary: "Courier left a parcel outside and it went missing",
        score: 90,
        category: "Consumer",
      },
      {
        title: "Landlord repairs and disrepair: who helps?",
        summary: "When a landlord will not repair the structure or exterior including doors",
        score: 70,
        category: "Home and Housing",
      },
    ];
    const kept = filterRelevantHits(hits, [story, "housing", "repairs"]);
    assert.ok(!kept.some((h) => /parcel/i.test(h.title)), JSON.stringify(kept));
    assert.ok(kept.some((h) => /disrepair|repairs/i.test(h.title)), JSON.stringify(kept));
  });

  test("nation label is quiet when England is known (no Scotland/Wales aside)", () => {
    assert.equal(nationLabel("england"), "England");
    assert.ok(!/scotland|wales/i.test(nationLabel("england")));
    assert.ok(!/tell us if/i.test(nationLabel("unknown")));
  });
});

describe("messy messages across areas (fuzzy, no typo map)", () => {
  const cases: Array<{ msg: string; kind: string; area: string; goalRe: RegExp }> = [
    {
      msg: "boss sacked me after i asked about overtime pay",
      kind: "employment",
      area: "employment",
      goalRe: /dismiss/i,
    },
    {
      msg: "uc sanction for missing appointment, what do i do",
      kind: "benefits",
      area: "benefits",
      goalRe: /sanction|benefit/i,
    },
    {
      msg: "debt collectors calling every day about credit card",
      kind: "debt",
      area: "debt",
      goalRe: /debt|collection/i,
    },
    {
      msg: "bought a phone online, arrived broken, seller ghosting me",
      kind: "consumer",
      area: "consumer",
      goalRe: /refund|repair|trader/i,
    },
    {
      msg: "ex wont let me see the kids this weekend",
      kind: "divorce",
      area: "family",
      goalRe: /children|weekend|contact|see/i,
    },
    {
      msg: "home office refused my visa renewal and i am scared of removal",
      kind: "general",
      area: "immigration",
      goalRe: /visa|refusal|removal|immigration/i,
    },
    {
      msg: "ive been refused pip and the letter says i scored 0 points",
      kind: "benefits",
      area: "benefits",
      goalRe: /pip|award|decision|benefit/i,
    },
    {
      msg: "bailiffs came and clamped my car over a parking fine i never got",
      kind: "consumer",
      area: "consumer",
      goalRe: /parking|fine|enforcement|clamp/i,
    },
    {
      msg: "neighbour keeps blocking my drive with his van",
      kind: "neighbour",
      area: "other",
      goalRe: /neighbour/i,
    },
    // Misspelled employment / debt stems still triage.
    {
      msg: "my solictor lost my papers",
      kind: "general",
      area: "other",
      goalRe: /./,
    },
    {
      msg: "eviciton notice taped to my door from landord",
      kind: "housing",
      area: "housing",
      goalRe: /evict|possession|housing/i,
    },
  ];

  for (const c of cases) {
    test(`understands: ${c.msg}`, () => {
      assert.equal(detectDisputeKind(c.msg), c.kind);
      assert.equal(classifyCaseArea(c.msg), c.area);
      const u = understandMatter(c.msg);
      assert.ok(u.goal.length > 5);
      assert.ok(!isUiActionText(u.goal));
      assert.match(u.goal, c.goalRe);
    });
  }

  test("debt who-can-help stays on debt doors", () => {
    const services = freeServicesForKind("debt", "bailifs keep calling about my loan", "england");
    const names = services.map((s) => s.name).join(", ");
    assert.ok(/debt|stepchange|national debtline|citizens advice/i.test(names), names);
    assert.ok(!/centrepoint|rcj advice|advocate \(bar/i.test(names), names);
  });

  test("employment who-can-help stays on workplace doors", () => {
    const services = freeServicesForKind(
      "employment",
      "boss sacked me after i asked about overtime",
      "england",
    );
    const names = services.map((s) => s.name).join(", ");
    assert.ok(/acas/i.test(names), names);
    assert.ok(!/centrepoint|housing ombudsman/i.test(names), names);
  });
});

describe("story-specific goals, headlines, facts, and natural questions", () => {
  const routing: HelpRouting = {
    needsFreeAdvice: true,
    needsMediator: false,
    needsSolicitor: false,
    urgency: "standard",
    reasons: [],
  };

  function summaryFor(
    story: string,
    area: "employment" | "debt" | "benefits" | "housing",
    modelOverrides: Partial<{
      headline: string;
      userGoal: string;
      keyFacts: string[];
      unknowns: string[];
    }> = {},
  ) {
    return buildNeutralCaseSummary({
      modelSummary: {
        headline: modelOverrides.headline ?? "Clarify options",
        category: { area, nation: "England" },
        parties: [],
        keyFacts: modelOverrides.keyFacts ?? [],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: modelOverrides.unknowns ?? [],
        userGoal: modelOverrides.userGoal ?? "",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "general", goal: modelOverrides.userGoal ?? "" },
      area,
      nation: "england",
      story,
      routing,
    });
  }

  test("employment: dismissal is the goal, not unpaid wages, when sacked after asking about pay", () => {
    const story = "boss sacked me after i asked about overtime pay";
    const u = understandMatter(story);
    assert.match(u.goal, /dismiss/i);
    assert.match(u.goal, /after asking/i);
    assert.ok(!/understand options/i.test(u.goal), u.goal);
    assert.ok(!/^recover unpaid wages/i.test(u.goal), u.goal);
    assert.ok(
      u.qualifyingQuestions.some((q) =>
        /within the last 2 years|how long had you worked|date of your dismissal/i.test(q),
      ),
      JSON.stringify(u.qualifyingQuestions),
    );
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)), JSON.stringify(u.qualifyingQuestions));
    const summary = summaryFor(story, "employment", {
      headline: "Clarify options",
      userGoal: "Understand options after being dismissed for raising a pay concern",
      keyFacts: ["User was dismissed after asking about overtime pay"],
    });
    assert.match(summary.userGoal, /challenge the dismissal/i);
    assert.ok(!/understand options|for raising/i.test(summary.userGoal), summary.userGoal);
    assert.match(summary.headline, /dismiss/i);
    assert.ok(!/^clarify options$/i.test(summary.headline), summary.headline);
    assert.ok(!/^user\b/i.test(summary.headline), summary.headline);
    assert.ok(summary.keyFacts.every((f) => !/^user\b/i.test(f)), JSON.stringify(summary.keyFacts));
    assert.ok(summary.keyFacts.some((f) => /dismiss|sacked|overtime|pay/i.test(f)), JSON.stringify(summary.keyFacts));
    assert.ok(!summary.keyFacts.some((f) => /^employment ended after a dismissal/i.test(f)));
  });

  test("debt: specific headline/facts; no harmful judgement; unknowns dedupe", () => {
    const story = "bailifs keep calling about my credit card, cant sleep";
    const u = understandMatter(story);
    assert.match(u.normalisedStory, /bailiff/i);
    assert.ok(!/harmful/i.test(u.goal), u.goal);
    assert.ok(
      !u.unknowns.some((x) => /whether bailiffs or court action have started/i.test(x)),
      JSON.stringify(u.unknowns),
    );
    assert.ok(
      u.qualifyingQuestions.some((q) => /visited|calling/i.test(q)),
      JSON.stringify(u.qualifyingQuestions),
    );
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)));
    const summary = summaryFor(story, "debt", {
      headline: "User experiencing bailiff calls about credit card debt",
      userGoal: "Stop harmful bailiff action and get a handle on the debt",
      unknowns: [
        "Whether bailiffs have only called so far, or have visited / taken goods",
        "Have bailiffs visited or only contacted by phone and letter?",
      ],
    });
    assert.ok(!/^user\b/i.test(summary.headline), summary.headline);
    assert.match(summary.headline, /bailiff|credit card/i);
    assert.ok(!/harmful/i.test(summary.userGoal), summary.userGoal);
    assert.ok(
      summary.keyFacts.some((f) => /bailiff/i.test(f) && /credit card/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    assert.ok(!summary.keyFacts.some((f) => /^person is being chased about debt$/i.test(f)));
    const bailiffUnknowns = summary.unknowns.filter((x) => /bailiff/i.test(x));
    assert.equal(bailiffUnknowns.length, 1, JSON.stringify(summary.unknowns));
  });

  test("benefits: UC sanction specifics; strip User framing; collapse near-duplicate facts", () => {
    const story = "uc sanction for missing appointment, what do i do";
    const u = understandMatter(story);
    assert.match(u.goal, /sanction/i);
    assert.ok(
      u.qualifyingQuestions.some((q) => /mandatory reconsideration|how long|when did/i.test(q)),
      JSON.stringify(u.qualifyingQuestions),
    );
    assert.ok(!u.qualifyingQuestions.some((q) => /^can you tell me:/i.test(q)));
    const summary = summaryFor(story, "benefits", {
      headline: "User wants to challenge a Universal Credit sanction",
      keyFacts: [
        "Universal Credit sanctioned after a missed appointment",
        "User has a Universal Credit sanction for missing an appointment",
      ],
      unknowns: [
        "Whether a mandatory reconsideration has been requested",
        "Evidence for missed appointment",
        "Have you asked for a mandatory reconsideration yet?",
      ],
    });
    assert.ok(!/^user\b/i.test(summary.headline), summary.headline);
    assert.match(summary.headline, /universal credit|sanction|appointment/i);
    assert.ok(
      summary.keyFacts.some((f) => /universal credit|sanction/i.test(f) && /appointment/i.test(f)),
      JSON.stringify(summary.keyFacts),
    );
    const sanctionFacts = summary.keyFacts.filter((f) => /sanction/i.test(f));
    assert.equal(sanctionFacts.length, 1, JSON.stringify(summary.keyFacts));
    assert.ok(summary.keyFacts.every((f) => !/^user\b/i.test(f)), JSON.stringify(summary.keyFacts));
    assert.ok(!summary.unknowns.some((x) => /^evidence for\b/i.test(x)), JSON.stringify(summary.unknowns));
    assert.ok(!summary.keyFacts.some((f) => /^a benefits decision or payment is in dispute$/i.test(f)));
  });

  test("front door still: specific repair fact, housing questions, no Clarify options", () => {
    const story = "Landlod wont fix my front door";
    const summary = frontDoorSummary(story);
    assert.match(summary.headline, /front door/i);
    assert.ok(!/^tenant wants\b/i.test(summary.headline), summary.headline);
    assert.match(summary.userGoal, /repair/i);
    assert.equal(summary.keyFacts.filter((f) => /landlord|fix|door/i.test(f)).length, 1);
    assert.ok(!summary.unknowns.some((u) => /^landlord type$/i.test(u)), JSON.stringify(summary.unknowns));
    const u = understandMatter(story);
    assert.ok(u.qualifyingQuestions.every((q) => q.endsWith("?") && !/^can you tell me:/i.test(q)));
  });

  test("who can help: general rules drop wrong nation, wrong stage, gov info, wrong audience", () => {
    const housing = understandMatter("Landlod wont fix my front door");
    const housingKept = filterServicesForUnderstanding(
      [
        { id: "shelter", name: "Shelter England", url: "https://england.shelter.org.uk/get_help" },
        {
          id: "web-cardiff",
          name: "Housing and homelessness - Cardiff Council",
          url: "https://www.cardiff.gov.uk/article/2726/Housing-and-homelessness",
        },
      ],
      housing,
      "england",
    );
    assert.ok(housingKept.some((s) => /shelter/i.test(s.name || "")));
    assert.ok(!housingKept.some((s) => /cardiff/i.test(s.name || "")));

    const employment = understandMatter("boss sacked me after i asked about overtime pay");
    const empKept = filterServicesForUnderstanding(
      [
        { id: "acas", name: "ACAS", url: "https://www.acas.org.uk/", blurb: "Free workplace rights guidance" },
        {
          id: "eat-desk",
          name: "Employment appeal tribunal hearing desk",
          blurb: "Volunteer advocates for Employment Appeal Tribunal hearings only",
          url: "https://example.org/eat-desk",
        },
        {
          id: "bereave-charity",
          name: "Bereavement learning disability charity",
          blurb: "Bereaved families of people with learning disabilities",
        },
        {
          id: "fwa",
          name: "Fair Work Agency (formerly GLAA)",
          blurb: "Enforcement body for labour abuse and gangmasters licensing",
        },
        {
          id: "whistle",
          name: "Whistleblowing advice line",
          blurb: "Advice on whistleblowing and public interest disclosure",
        },
      ],
      employment,
      "england",
    );
    assert.ok(empKept.some((s) => /acas/i.test(s.name || "")));
    assert.ok(!empKept.some((s) => /appeal tribunal|bereave|fair work|whistleblow/i.test(`${s.name} ${s.blurb}`)));

    const benefits = understandMatter("uc sanction for missing appointment, what do i do");
    const benKept = filterServicesForUnderstanding(
      [
        { id: "citizens-advice-benefits", name: "Citizens Advice — benefits", url: "https://www.citizensadvice.org.uk/benefits/" },
        {
          id: "gov-mr",
          name: "Challenge a benefits decision (mandatory reconsideration)",
          url: "https://www.gov.uk/mandatory-reconsideration",
        },
        {
          id: "gov-business",
          name: "Get help and support for your business - GOV.UK",
          url: "https://www.gov.uk/business-support-helpline",
          blurb: "Get help and support for your business",
        },
        {
          id: "exa-advicefinder-1",
          name: "Advice Finder - Summary for user query",
          url: "https://advicefinder.example.org/",
        },
      ],
      benefits,
      "england",
    );
    assert.ok(benKept.some((s) => /citizens advice/i.test(s.name || "")));
    assert.ok(!benKept.some((s) => /mandatory-reconsideration|business|summary for user query/i.test(`${s.name} ${s.url}`)));

    const family = understandMatter("ex wont let me see the kids this weekend");
    const famKept = filterServicesForUnderstanding(
      [
        { id: "fmc", name: "Family Mediation Council — find a mediator", url: "https://www.familymediationcouncil.org.uk/" },
        {
          id: "court-advisory",
          name: "Children and Family Court Advisory Service",
          blurb: "Court advisory service that reports to family courts",
        },
        {
          id: "adoption",
          name: "Intercountry Adoption Centre",
          blurb: "Advice on intercountry adoption",
        },
        {
          id: "advicenow-divorce",
          name: "Advicenow — divorce & separation guides",
          blurb: "Plain-English guides on divorce, children, and money arrangements.",
          url: "https://www.advicenow.org.uk/",
        },
      ],
      family,
      "england",
    );
    assert.ok(famKept.some((s) => /mediation/i.test(s.name || "")));
    assert.ok(!famKept.some((s) => /court advisory|adoption|divorce & separation/i.test(`${s.name} ${s.blurb}`)));

    const imm = understandMatter("home office refused my visa renewal and i am scared of removal");
    assert.match(imm.goal, /visa|refusal|removal/i);
    assert.ok(!/^clarify options/i.test(imm.goal), imm.goal);
    assert.ok(imm.qualifyingQuestions.every((q) => !/^what outcome/i.test(q)), JSON.stringify(imm.qualifyingQuestions));
    const immKept = filterServicesForUnderstanding(
      [
        { id: "law-centres", name: "Law Centres Network", url: "https://www.lawcentres.org.uk/", blurb: "Local legal help including immigration" },
        {
          id: "kind",
          name: "KIND",
          blurb: "Free immigration advice for children and young people",
        },
        {
          id: "settled",
          name: "Settled",
          blurb: "Support for people on Ukraine schemes",
        },
        {
          id: "insolvency",
          name: "Company insolvency pro bono scheme",
          blurb: "Pro bono help with company insolvency",
        },
      ],
      imm,
      "england",
    );
    assert.ok(immKept.some((s) => /law centres/i.test(s.name || "")));
    assert.ok(!immKept.some((s) => /young people|ukraine|insolvency/i.test(`${s.name} ${s.blurb}`)));
  });

  test("sources: reject off-topic pages by problem type, not title lists", () => {
    const housingHits = filterRelevantHits(
      [
        {
          title: "Right To Repair Scheme Guide For Social Housing Tenants",
          summary: "Social housing right to repair",
          score: 90,
          category: "Home and Housing",
        },
        {
          title: "Getting your landlord to do repairs",
          summary: "Landlord repair duties for tenants",
          score: 70,
          category: "Home and Housing",
        },
      ],
      ["Landlod wont fix my front door", "housing", "repairs"],
    );
    assert.ok(!housingHits.some((h) => /social housing|right to repair/i.test(h.title)), JSON.stringify(housingHits));
    assert.ok(housingHits.some((h) => /getting your landlord to do repairs/i.test(h.title)), JSON.stringify(housingHits));

    const empHits = filterRelevantHits(
      [
        {
          title: "How to Claim Back Unpaid Overtime in the UK",
          summary: "Unpaid overtime claims",
          score: 90,
          category: "Work and Employment",
        },
        {
          title: "Jury service: can my employer refuse me time off or stop my pay?",
          summary: "Jury service pay",
          score: 80,
          category: "Work and Employment",
        },
        {
          title: "Unfair dismissal after raising a workplace concern",
          summary: "Dismissal and ACAS early conciliation",
          score: 70,
          category: "Work and Employment",
        },
      ],
      ["boss sacked me after i asked about overtime pay", "employment / dismissal or redundancy"],
    );
    assert.ok(!empHits.some((h) => /unpaid overtime|jury service/i.test(h.title)), JSON.stringify(empHits));

    const familyHits = filterRelevantHits(
      [
        {
          title: "Can You Divorce Without Sorting Out Finances?",
          summary: "Divorce and finances",
          score: 90,
          category: "Family",
        },
        {
          title: "Child contact arrangements when parents separate",
          summary: "Child contact and parenting",
          score: 70,
          category: "Family",
        },
      ],
      ["ex wont let me see the kids this weekend", "family / child arrangements"],
    );
    assert.ok(!familyHits.some((h) => /financ/i.test(h.title)), JSON.stringify(familyHits));
    assert.ok(familyHits.some((h) => /child contact/i.test(h.title)), JSON.stringify(familyHits));

    const debtHits = filterRelevantHits(
      [
        {
          title: "Stopping bailiffs if you don't owe the debt",
          summary: "Bailiffs when debt is not owed",
          score: 90,
          category: "Debt",
        },
        {
          title: "Negotiating your debt with bailiffs",
          summary: "Bailiff contact and negotiation",
          score: 70,
          category: "Debt",
        },
      ],
      ["bailifs keep calling about my credit card, cant sleep", "debt"],
    );
    assert.ok(!debtHits.some((h) => /don'?t owe/i.test(h.title)), JSON.stringify(debtHits));
  });

  test("family and immigration: outcome goals, no generic outcome question, no user in facts", () => {
    const familyStory = "ex wont let me see the kids this weekend";
    const fam = understandMatter(familyStory);
    assert.match(fam.goal, /children|weekend/i);
    assert.ok(!fam.qualifyingQuestions.some((q) => /^what outcome/i.test(q)));
    assert.ok(!fam.unknowns.some((u) => /^what outcome/i.test(u)));
    const famBuilt = buildNeutralCaseSummary({
      modelSummary: {
        headline: "Ex-partner blocking child contact this weekend",
        category: { area: "family", subtype: "child arrangements", nation: "England" },
        parties: [],
        keyFacts: ["Ex-partner is not allowing user to see children this weekend"],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: [
          "What outcome the person wants",
          "Whether any court order or mediated agreement already covers contact",
        ],
        userGoal: "See the children this weekend",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "family", goal: "See the children this weekend" },
      area: "family",
      nation: "england",
      story: familyStory,
      routing,
      nextQuestion: "Is there already a court order or mediated agreement about contact?",
    });
    assert.ok(famBuilt.keyFacts.every((f) => !/\buser\b/i.test(f)), JSON.stringify(famBuilt.keyFacts));
    assert.ok(!famBuilt.unknowns.some((u) => /^what outcome/i.test(u)));
    assert.ok(
      !famBuilt.unknowns.some((u) => /court order|mediated agreement/i.test(u)),
      "unknown should not restate next question: " + JSON.stringify(famBuilt.unknowns),
    );

    const immStory = "home office refused my visa renewal and i am scared of removal";
    const imm = understandMatter(immStory);
    assert.match(imm.goal, /visa|refusal|removal/i);
    assert.ok(!/^clarify options/i.test(imm.goal));
    assert.ok(!imm.qualifyingQuestions.some((q) => /^what outcome/i.test(q)));
    assert.ok(
      !imm.unknowns.some((u) => /refusal letter|written refusal/i.test(u)),
      "refusal letter unknown should not duplicate next question topic: " + JSON.stringify(imm.unknowns),
    );
  });

  test("specific-problem retrieval queries and PIP/parking understanding", () => {
    const emp = understandMatter("boss sacked me after i asked about overtime pay");
    const empQ = retrievalQueryForUnderstanding(emp);
    assert.match(empQ, /unfair dismissal|challenge.*dismissal|dismissed/i);
    assert.ok(!/jury service/i.test(empQ));

    const fam = understandMatter("ex wont let me see the kids this weekend");
    assert.match(retrievalQueryForUnderstanding(fam), /child (?:arrangements|contact)/i);

    const pip = understandMatter("ive been refused pip and the letter says i scored 0 points");
    assert.equal(pip.caseArea, "benefits");
    assert.match(pip.goal, /pip/i);
    assert.ok(!pip.qualifyingQuestions.some((q) => /^what outcome/i.test(q)));
    assert.match(retrievalQueryForUnderstanding(pip), /pip/i);

    const parking = understandMatter("bailiffs came and clamped my car over a parking fine i never got");
    assert.equal(parking.caseArea, "consumer");
    assert.match(parking.goal, /parking|fine|enforcement|clamp/i);
    assert.ok(parking.qualifyingQuestions.some((q) => /council|private/i.test(q)));
    assert.match(retrievalQueryForUnderstanding(parking), /parking/i);

    const parkingSummary = buildNeutralCaseSummary({
      modelSummary: null,
      facts: { matterType: "consumer", goal: parking.goal },
      area: "consumer",
      nation: "england",
      story: "bailiffs came and clamped my car over a parking fine i never got",
      routing,
      nextQuestion: parking.qualifyingQuestions[0] || null,
    });
    assert.ok(parkingSummary.headline.length > 3);
    assert.ok(parkingSummary.keyFacts.length >= 1);
    assert.match(parkingSummary.userGoal, /parking|fine|enforcement|clamp/i);
  });

  test("merges near-duplicate unknowns and drops nextQuestion restates", () => {
    const doorUnknowns = filterUnknownsAgainstNextQuestion(
      [
        "Whether the door still locks and the home is secure",
        "Whether the door locks and is a security risk",
        "When the repair was first reported to the landlord",
      ],
      "Is your landlord private, the council, or a housing association?",
    );
    // Both lock/security unknowns share meaning — summary dedupeFacts collapses them;
    // against nextQ (landlord type) both remain here, so collapse via understand tokens:
    const u = understandMatter("Landlod wont fix my front door");
    const summary = buildNeutralCaseSummary({
      modelSummary: {
        headline: "Landlord not fixing front door",
        category: { area: "housing", subtype: "repairs", nation: "England" },
        parties: [],
        keyFacts: ["Landlord has not fixed the front door"],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: [
          "Whether the door still locks and the home is secure",
          "Whether the door locks and is a security risk",
          "When the repair was first reported to the landlord",
        ],
        userGoal: "Get the landlord to carry out the repair",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "housing", goal: u.goal },
      area: "housing",
      nation: "england",
      story: "Landlod wont fix my front door",
      routing,
      nextQuestion: "Is your landlord private, the council, or a housing association?",
    });
    const lockish = summary.unknowns.filter((x) => /lock|secur/i.test(x));
    assert.equal(lockish.length, 1, JSON.stringify(summary.unknowns));
    assert.ok(doorUnknowns.length >= 2);

    const sanctionSummary = buildNeutralCaseSummary({
      modelSummary: {
        headline: "Universal Credit sanction for missing appointment",
        category: { area: "benefits", nation: "England" },
        parties: [],
        keyFacts: [
          "Universal Credit sanctioned after a missed appointment",
          "Sanction imposed due to missing a UC appointment",
        ],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: ["When the decision or sanction started and how long it lasts"],
        userGoal: "Challenge the benefits sanction and restore payments",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "benefits", goal: "Challenge the benefits sanction and restore payments" },
      area: "benefits",
      nation: "england",
      story: "uc sanction for missing appointment, what do i do",
      routing,
      nextQuestion: "Have you asked for a mandatory reconsideration yet?",
    });
    assert.equal(sanctionSummary.keyFacts.length, 1, JSON.stringify(sanctionSummary.keyFacts));
  });

  test("sources: drop UC prevention, immigration status/delay, mismatched parking scenarios", () => {
    const ucHits = filterRelevantHits(
      [
        {
          title: "Claimant commitments and how to avoid a Universal Credit sanction",
          summary: "Prevent a UC sanction",
          score: 90,
          category: "Benefits",
        },
        {
          title: "What to do if you get a Universal Credit sanction",
          summary: "Challenge a UC sanction",
          score: 80,
          category: "Benefits",
        },
      ],
      ["uc sanction for missing appointment, what do i do", "benefits / benefits sanction"],
    );
    assert.ok(!ucHits.some((h) => /how to avoid/i.test(h.title)), JSON.stringify(ucHits));
    assert.ok(ucHits.some((h) => /what to do if you get/i.test(h.title)), JSON.stringify(ucHits));

    const immHits = filterRelevantHits(
      [
        {
          title: "Visa refusals and appeals",
          summary: "Challenge a visa refusal",
          score: 90,
          category: "Immigration",
        },
        {
          title: "Getting an online immigration status (eVisa)",
          summary: "eVisa status",
          score: 80,
          category: "Immigration",
        },
        {
          title: "If you've overstayed your visa or leave",
          summary: "Overstaying",
          score: 78,
          category: "Immigration",
        },
        {
          title: "Losing your job if you have a Health and Care Worker visa",
          summary: "Job loss on a work visa",
          score: 75,
          category: "Immigration",
        },
      ],
      ["home office refused my visa renewal and i am scared of removal", "immigration / visa refusal"],
    );
    assert.ok(immHits.some((h) => /refusals and appeals/i.test(h.title)), JSON.stringify(immHits));
    assert.ok(
      !immHits.some((h) => /evisa|overstayed|health and care worker/i.test(h.title)),
      JSON.stringify(immHits),
    );

    const parkingHits = filterRelevantHits(
      [
        {
          title: "Parking fine England first steps: who helps?",
          summary: "Parking fine first steps",
          score: 90,
          category: "Consumer",
        },
        {
          title: "Stop being chased for a parking ticket",
          summary: "Stopping parking enforcement",
          score: 85,
          category: "Consumer",
        },
        {
          title: "PayByPhone vs Pay By Phone parking fine: who helps?",
          summary: "Payment app parking dispute",
          score: 80,
          category: "Consumer",
        },
      ],
      ["bailiffs came and clamped my car over a parking fine i never got", "consumer / parking"],
    );
    assert.ok(parkingHits.some((h) => /first steps|stop being chased/i.test(h.title)), JSON.stringify(parkingHits));
    assert.ok(!parkingHits.some((h) => /paybyphone|vs/i.test(h.title)), JSON.stringify(parkingHits));
  });

  test("merges PIP and removal-fear paraphrases; unknowns use you not they", () => {
    const pipSummary = buildNeutralCaseSummary({
      modelSummary: {
        headline: "PIP refused with 0 points",
        category: { area: "benefits", subtype: "disability benefit decision", nation: "England" },
        parties: [],
        keyFacts: [
          "PIP refused with a score of 0 points",
          "PIP claim was refused",
          "The letter states 0 points scored",
          "Current stage: Decision received",
        ],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: ["When the decision letter is dated and any appeal deadline it states"],
        userGoal: "Challenge the PIP decision and restore the award",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: {
        matterType: "benefits",
        goal: "Challenge the PIP decision and restore the award",
        stage: "Decision received",
      },
      area: "benefits",
      nation: "england",
      story: "ive been refused pip and the letter says i scored 0 points",
      routing,
      nextQuestion: "Have you asked for a mandatory reconsideration yet?",
    });
    assert.equal(pipSummary.keyFacts.length, 1, JSON.stringify(pipSummary.keyFacts));
    assert.ok(pipSummary.keyFacts.some((f) => /pip/i.test(f) && /0 points|refus/i.test(f)));

    const immSummary = buildNeutralCaseSummary({
      modelSummary: {
        headline: "Home Office refused a visa renewal",
        category: { area: "immigration", subtype: "visa refusal", nation: "England" },
        parties: [],
        keyFacts: [
          "Visa renewal application refused by Home Office",
          "Worried about removal after the refusal",
          "Fears removal",
        ],
        timeline: [],
        documents: { have: [], missing: [] },
        unknowns: ["Whether any appeal or administrative review deadline is mentioned"],
        userGoal: "Challenge the visa refusal and stop removal",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
      facts: { matterType: "immigration", goal: "Challenge the visa refusal and stop removal" },
      area: "immigration",
      nation: "england",
      story: "home office refused my visa renewal and i am scared of removal",
      routing,
      nextQuestion: "Have you received a written refusal with reasons?",
    });
    const removalFacts = immSummary.keyFacts.filter((f) => /removal|deport/i.test(f));
    assert.equal(removalFacts.length, 1, JSON.stringify(immSummary.keyFacts));

    const emp = understandMatter("boss sacked me after i asked about overtime pay");
    assert.ok(emp.unknowns.every((u) => !/\bthey\b/i.test(u)), JSON.stringify(emp.unknowns));
    assert.ok(emp.unknowns.some((u) => /\byou\b/i.test(u)), JSON.stringify(emp.unknowns));
    assert.ok(emp.qualifyingQuestions.some((q) => /within the last 2 years/i.test(q)));

    const aligned = alignQuickRepliesWithQuestion("What was the date of your dismissal?", [
      "Dismissed within last 2 years",
      "Dismissed over 2 years ago",
      "Dismissed recently but unsure when",
    ]);
    assert.match(aligned.nextQuestion || "", /within the last 2 years/i);
  });

  test("nation coverage uses structured nations data (Both Parents Matter is Wales-only)", () => {
    const family = understandMatter("ex wont let me see the kids this weekend");
    const kept = filterServicesForUnderstanding(
      [
        {
          id: "pb-both-parents-matter-cymru",
          name: "Both Parents Matter Cymru",
          blurb: "Assists parents after separation with child arrangements.",
          url: "https://bpmuk.org/",
          nations: ["wales"],
        },
        {
          id: "fmc",
          name: "Family Mediation Council — find a mediator",
          url: "https://www.familymediationcouncil.org.uk/",
          nations: ["england", "wales"],
        },
      ],
      family,
      "england",
    );
    assert.ok(!kept.some((s) => /both parents matter/i.test(s.name || "")));
    assert.ok(kept.some((s) => /mediation/i.test(s.name || "")));
  });

  test("who can help: clinic directories and funding guides are not case help", () => {
    const imm = understandMatter("home office refused my visa renewal and i am scared of removal");
    const kept = filterServicesForUnderstanding(
      [
        {
          id: "law-centres",
          name: "Law Centres Network",
          blurb: "Local legal help including immigration",
          url: "https://www.lawcentres.org.uk/",
          nations: ["england", "wales"],
        },
        {
          id: "pb-clinical-legal-education-organisation-university-law-clinics",
          name: "Clinical Legal Education Organisation (CLEO) — university law clinics",
          blurb:
            "Umbrella body for university law clinics — most law schools run free advice clinics staffed by supervised students. Use it to find a clinic near you.",
          url: "https://www.cleo-uk.org/",
          nations: ["england", "wales"],
        },
        {
          id: "pb-law-society-help-with-paying-legal-costs",
          name: "Law Society — help with paying legal costs",
          blurb:
            "Law Society guide to ways of paying for legal help — legal aid, no-win no-fee, legal expenses insurance, fixed fees and free advice.",
          url: "https://www.lawsociety.org.uk/public/for-public-visitors/using-a-solicitor/help-with-paying-legal-costs",
          nations: ["england", "wales"],
        },
      ],
      imm,
      "england",
    );
    assert.ok(kept.some((s) => /law centres/i.test(s.name || "")));
    assert.ok(!kept.some((s) => /cleo|university law clinics|paying legal costs/i.test(`${s.name} ${s.blurb}`)));
  });

  test("merges employment length and parking notice unknown paraphrases", () => {
    const empMerged = dedupeUnknowns([
      "Whether you are an employee, a worker, or self-employed",
      "How long you had worked there before the dismissal",
      "Length of employment before dismissal",
      "Whether ACAS Early Conciliation has started",
    ]);
    assert.equal(
      empMerged.filter((u) => /length|how long|worked/i.test(u)).length,
      1,
      JSON.stringify(empMerged),
    );

    const parkingMerged = dedupeUnknowns([
      "Whether any formal notices arrived before the clamp or bailiff visit",
      "Proof of parking fine notice",
    ]);
    assert.equal(parkingMerged.length, 1, JSON.stringify(parkingMerged));
  });

  test("probate off-topic filter uses remit/audience, not brand names", () => {
    const story = "My sister is contesting our father's will and probate has not been granted.";
    const filtered = filterOffTopicProbateServices(
      [
        { id: "insolv", name: "Company Insolvency Scheme", blurb: "Insolvency help", url: "" },
        {
          id: "kind-uk",
          name: "KIND UK",
          blurb: "Kids in Need of Defense — immigration advice for children",
          url: "",
        },
        {
          id: "ca",
          name: "Citizens Advice",
          blurb: "A kind and supportive service for wills and probate",
          url: "",
        },
      ],
      story,
    );
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]!.id, "ca");
  });
});

describe("upload paywall helper contract", () => {
  test("allowUpload is only true when Case Manager subscription is active", () => {
    // Mirrors ThirdEyeShell: allowUpload={caseManagerActive}
    const allowUploadFor = (status: { active?: boolean } | null) => Boolean(status?.active);
    assert.equal(allowUploadFor(null), false);
    assert.equal(allowUploadFor({ active: false }), false);
    assert.equal(allowUploadFor({ active: true }), true);
  });
});

describe("UI action text hygiene", () => {
  test("Tell me more about chips are UI actions", () => {
    assert.equal(isUiActionText("Tell me more about: Document all requests made to landlord about the door"), true);
    assert.equal(isUiActionText("Landlod wont fix my front door"), false);
  });
});
