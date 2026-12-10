/** Round 3 advisor fixes. Run with: npm run test:advisor */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildNeutralCaseSummary,
  classifyCaseArea,
  enforceHelpRouting,
  enforceReplyDiscipline,
  isExplicitPersonRequest,
  locationWasAsked,
  resolveCaseArea,
  shouldEscalateVague,
  shouldShowCaseSummary,
} from "../advisor-rules";
import { checkNoMeritsLanguage, sanitiseMeritsLanguage } from "../../safety/reply-safety";
import { isWillsProbateStory } from "../free-services";
import { ADD_TOWN_CHIP, advanceAdvocateFlow } from "../advocate-flow";
import { createInitialFlow } from "../flow";
import type { CaseArea, CaseSummary, HelpRouting } from "../advocate-types";

// Real 14-message probate chat (run B: the user gives Tunbridge Wells after turn 1).
const PROBATE_RUN_B = [
  "my sister is the executor of the will of my late father. We are estranged",
  "Tunbridge Wells",
  "no but im curious",
  "no i dont know where she is",
  "no",
  "I need a solicitors help",
  "yes",
  "what docs do i need",
  "death certificate",
  "i have copy of will",
  "no notification",
  "no like i sadid i dont know where she is",
  "cant find her",
  "can i speak with a solicitor?",
  "no but i wouold like to speak to free legal advice",
];
// Areas the model guessed in the round-3 replay (it drifted to housing on short follow-ups).
const MODEL_AREA_GUESSES: Record<number, CaseArea> = { 4: "housing", 11: "housing", 12: "housing", 13: "housing" };

const ROUTING_OFF: HelpRouting = {
  needsFreeAdvice: false,
  needsMediator: false,
  needsSolicitor: false,
  urgency: "standard",
  reasons: [],
};

describe("Blocker: established area and routing stay sticky", () => {
  test("probate replay with Tunbridge Wells: area stays wills-probate and routing holds on every turn", () => {
    let story = "";
    let priorArea: CaseArea | null = null;
    let priorRouting: HelpRouting | null = null;
    PROBATE_RUN_B.forEach((msg, i) => {
      const turn = i + 1;
      story = story ? `${story}\n${msg}` : msg;
      const area = resolveCaseArea({
        story,
        latestMessage: msg,
        modelArea: MODEL_AREA_GUESSES[turn] ?? "wills-probate",
        priorArea,
      });
      assert.equal(area, "wills-probate", `turn ${turn} area`);
      const routing = enforceHelpRouting({
        story,
        latestMessage: msg,
        area,
        // The model forgets the solicitor on short turns; rules + sticky prior must hold it.
        modelRouting: MODEL_AREA_GUESSES[turn] ? ROUTING_OFF : undefined,
        priorRouting,
        priorArea,
      });
      assert.equal(routing.needsSolicitor, true, `turn ${turn} solicitor`);
      assert.equal(routing.needsFreeAdvice, true, `turn ${turn} free advice`);
      // Estranged but no dispute over the estate: no mediator, consistently.
      assert.equal(routing.needsMediator, false, `turn ${turn} mediator`);
      priorArea = area;
      priorRouting = routing;
    });
  });

  test("a substantive new message on another topic can still switch area", () => {
    assert.equal(
      resolveCaseArea({
        story: "my dad's will\nmy landlord has served me a section 21 notice today",
        latestMessage: "my landlord has served me a section 21 notice today",
        priorArea: "wills-probate",
      }),
      "housing",
    );
    // Short follow-up with a stray keyword does not switch.
    assert.equal(
      resolveCaseArea({ story: "x", latestMessage: "landlord?", priorArea: "wills-probate", modelArea: "housing" }),
      "wills-probate",
    );
  });

  test("first turn prefers the deterministic area over the model's guess", () => {
    assert.equal(
      resolveCaseArea({ story: "I will be dismissed next week", latestMessage: "I will be dismissed next week", modelArea: "wills-probate" }),
      "employment",
    );
    assert.equal(
      resolveCaseArea({ story: "something odd", latestMessage: "something odd", modelArea: "consumer" }),
      "consumer",
    );
  });
});

describe("'will' as a verb after a person", () => {
  test("'my mum will evict me' is housing, not probate", () => {
    const story = "my mum will evict me";
    assert.equal(classifyCaseArea(story), "housing");
    assert.equal(isWillsProbateStory(story), false);
  });
  test("'his will be' / 'dad will sack me' are not probate; possessive wills are", () => {
    assert.equal(isWillsProbateStory("he said his will be done and my dad will sack me"), false);
    assert.equal(classifyCaseArea("my dad will sack me from the family firm, he is my employer"), "employment");
    assert.equal(classifyCaseArea("my mum's will left everything to my brother"), "wills-probate");
    assert.equal(classifyCaseArea("his will left me nothing"), "wills-probate");
    assert.equal(classifyCaseArea("I have a copy of will"), "wills-probate");
  });
});

describe("Mediator scope", () => {
  test("probate without a family dispute: solicitor + free advice, no mediator", () => {
    const story = "my sister is the executor of the will of my late father. We are estranged";
    const r = enforceHelpRouting({ story, latestMessage: story, area: "wills-probate", modelRouting: { needsMediator: true } });
    assert.equal(r.needsMediator, false);
    assert.equal(r.needsSolicitor, true);
  });
  test("probate with a family dispute over the estate: mediator", () => {
    const story = "my brother is the executor and refuses to share the will";
    const r = enforceHelpRouting({ story, latestMessage: story, area: "wills-probate" });
    assert.equal(r.needsMediator, true);
  });
  test("employment goes to ACAS, not a mediator (unless the user asks for mediation)", () => {
    const story = "I will be dismissed next week";
    const r = enforceHelpRouting({ story, latestMessage: story, area: "employment", modelRouting: { needsMediator: true } });
    assert.equal(r.needsMediator, false);
    assert.equal(r.needsFreeAdvice, true);
    assert.ok(r.reasons.some((x) => /acas/i.test(x)));
    const asked = enforceHelpRouting({ story: `${story}\ncan we try mediation?`, latestMessage: "can we try mediation?", area: "employment" });
    assert.equal(asked.needsMediator, true);
  });
});

describe("Case summary clean-up", () => {
  const routing: HelpRouting = { needsFreeAdvice: true, needsMediator: false, needsSolicitor: true, urgency: "standard", reasons: [] };
  const story = [
    "my sister is the executor of the will of my late father. We are estranged",
    "no i dont know where she is",
    "death certificate",
    "i have copy of will",
    "no notification",
  ].join("\n");
  const modelSummary = {
    headline: "User seeks free legal advice about will and missing sister",
    category: { area: "wills-probate", nation: "England" },
    parties: [
      { role: "user" },
      { role: "executor/sister" },
      { role: "deceased/father" },
      { role: "sister", relationship: "estranged" },
      { role: "late father" },
      { role: "sister, executor" },
    ],
    keyFacts: [
      "Sister is executor",
      "User and sister are estranged",
      "Document held: will",
      "User's sister is executor of late father's will",
      "User is estranged from sister",
      "User does not know sister's whereabouts",
    ],
    timeline: [],
    documents: { have: ["will", "Copy of will", "Copy of will\n\nno notification"], missing: ["grant of probate", "death certificate"] },
    unknowns: ["probate status", "death certificate", "Whether probate has started"],
    userGoal: "Understand next steps",
    urgency: "standard",
    deadlines: [],
    stepsAlreadyTaken: [],
    suggestedHelp: ["free-advice", "solicitor"],
  } as unknown as CaseSummary;
  const s = buildNeutralCaseSummary({ modelSummary, facts: { documentsHeld: ["will"] }, area: "wills-probate", nation: "england", story, routing });

  test("parties collapse to role + relationship", () => {
    const roles = s.parties.map((p) => p.role);
    assert.deepEqual(roles, ["User", "Sister", "Father"]);
    const sister = s.parties.find((p) => p.role === "Sister")!;
    assert.match(sister.relationship || "", /executor/);
    assert.match(sister.relationship || "", /estranged/);
    assert.match(s.parties.find((p) => p.role === "Father")!.relationship || "", /deceased/);
  });
  test("key facts are de-duplicated", () => {
    assert.equal(s.keyFacts.filter((f) => /executor/i.test(f)).length, 1);
    assert.equal(s.keyFacts.filter((f) => /estranged/i.test(f)).length, 1);
    assert.ok(!s.keyFacts.some((f) => /^document held/i.test(f)));
  });
  test("documents are split and cleaned; nothing appears as both missing and unknown", () => {
    assert.ok(!s.documents.have.some((d) => /\n|notification/i.test(d)));
    assert.equal(s.documents.have.length, 1);
    // The user never said the death certificate or grant is missing, so they are unknowns, not missing.
    assert.equal(s.documents.missing.length, 0);
    assert.equal(s.unknowns.filter((u) => /death certificate/i.test(u)).length, 1);
    for (const m of s.documents.missing) assert.ok(!s.unknowns.includes(m));
  });
  test("parties the user never mentioned are dropped; a bare Executor folds into the named relative", () => {
    const out = buildNeutralCaseSummary({
      modelSummary: {
        ...modelSummary,
        parties: [
          { role: "Executor" },
          { role: "Beneficiary" },
          { role: "Sister" },
          { role: "User", relationship: "beneficiary" },
          { role: "tenant" },
        ],
      },
      facts: {},
      area: "wills-probate",
      nation: "england",
      story,
      routing,
    });
    assert.deepEqual(out.parties.map((p) => p.role), ["Sister", "User"]);
    assert.match(out.parties.find((p) => p.role === "Sister")!.relationship || "", /executor/);
    assert.equal(out.parties.find((p) => p.role === "User")!.relationship, undefined);
  });
  test("near-duplicate facts and unknowns collapse; unconfirmed 'missing' facts are dropped", () => {
    const out = buildNeutralCaseSummary({
      modelSummary: {
        ...modelSummary,
        keyFacts: ["User holds a copy of the will", "User has a copy of the will", "Death certificate and estate correspondence are missing"],
        unknowns: ["Sister's whereabouts", "Where executor sister is", "Copies of will or probate"],
      },
      facts: {},
      area: "wills-probate",
      nation: "england",
      story,
      routing,
    });
    assert.equal(out.keyFacts.filter((f) => /copy of the will/i.test(f)).length, 1);
    assert.ok(!out.keyFacts.some((f) => /missing/i.test(f)));
    assert.equal(out.unknowns.filter((u) => /sister/i.test(u)).length, 1);
  });
  test("hedged 'have' documents become unknowns; date facts and fallback quotes don't duplicate", () => {
    const out = buildNeutralCaseSummary({
      modelSummary: {
        ...modelSummary,
        keyFacts: ["Ex-partner stopped contact 3 months ago", "User wants to see children", "Couple never married"],
        documents: { have: ["will (unknown if user has a copy)", "death certificate (user asked about)"], missing: [] },
      },
      facts: { dates: ["3 months ago"] },
      area: "family",
      nation: "england",
      story: "my ex wont let me see my kids\nshe stopped contact 3 months ago",
      routing,
    });
    assert.equal(out.documents.have.length, 0);
    assert.ok(out.unknowns.some((u) => /death certificate/i.test(u)));
    assert.ok(!out.keyFacts.some((f) => /^date mentioned/i.test(f)));
    assert.ok(!out.keyFacts.some((f) => /^user said:/i.test(f)));
  });
  test("executor is not attached to the deceased parent; 'no documents' facts drop once a document is held", () => {
    const out = buildNeutralCaseSummary({
      modelSummary: {
        ...modelSummary,
        parties: [{ role: "User" }, { role: "Father" }, { role: "Executor" }, { role: "Sister" }],
        keyFacts: ["No documents held yet", "Sister is executor but whereabouts unknown", "User has copy of will"],
        documents: { have: ["copy of will"], missing: [] },
      },
      facts: {},
      area: "wills-probate",
      nation: "england",
      story,
      routing,
    });
    assert.doesNotMatch(out.parties.find((p) => p.role === "Father")!.relationship || "", /executor/);
    assert.match(out.parties.find((p) => p.role === "Father")!.relationship || "", /deceased/);
    assert.match(out.parties.find((p) => p.role === "Sister")!.relationship || "", /executor/);
    assert.ok(!out.keyFacts.some((f) => /^no documents/i.test(f)));
  });
  test("the parties merge accepts a typed relationship on every source", () => {
    const merged = buildNeutralCaseSummary({
      modelSummary: { ...modelSummary, parties: [{ role: "Brother", relationship: "executor" }] },
      facts: { parties: ["brother"] },
      area: "wills-probate",
      nation: "england",
      story: "my brother is executor",
      routing,
    });
    assert.equal(merged.parties.length, 1);
    assert.equal(merged.parties[0]!.relationship, "executor");
  });
});

describe("Question and location discipline", () => {
  const routing: HelpRouting = { needsFreeAdvice: true, needsMediator: false, needsSolicitor: true, urgency: "standard", reasons: [] };
  const base = {
    quickReplies: ["Yes", "No"],
    hasChecklist: true,
    hasLocation: false,
    hasNation: false,
    hasDeadline: false,
    routing,
    currentIsVague: false,
    escalated: false,
  };
  test("chips that answered a stripped location question are dropped on vague turns", () => {
    const out = enforceReplyDiscipline({
      ...base,
      reply: "Family matters vary. What area are you in?",
      quickReplies: ["London", "Manchester"],
      turnCount: 2,
      hasChecklist: false,
      currentIsVague: true,
    });
    assert.doesNotMatch(out.reply, /\?/);
    assert.ok(!out.quickReplies.includes("London"));
  });
  test("an unknown nation does not keep questions open after turn 2", () => {
    const out = enforceReplyDiscipline({ ...base, reply: "You have the will. Has probate been granted?", turnCount: 6, locationAsked: true });
    assert.doesNotMatch(out.reply, /\?/);
    assert.deepEqual(out.quickReplies, []);
  });
  test("once a location has been asked, the model's location question is stripped", () => {
    const out = enforceReplyDiscipline({ ...base, reply: "Thanks. What town are you in?", turnCount: 2, hasChecklist: false, locationAsked: true });
    assert.doesNotMatch(out.reply, /town/i);
  });
  test("locationWasAsked spots earlier town / nation questions", () => {
    assert.equal(locationWasAsked(["What town or postcode are you near so I can match local help?"]), true);
    assert.equal(locationWasAsked(["Are you in England or Wales?"]), true);
    assert.equal(locationWasAsked(["You live in a town house."]), false);
  });
  test("the 'add my town' chip asks for the location locally, without a model turn", async () => {
    const state = createInitialFlow(true, true);
    const r = await advanceAdvocateFlow(state, ADD_TOWN_CHIP);
    const last = r.state.messages[r.state.messages.length - 1]!;
    assert.equal(last.role, "shaman");
    assert.match(last.text, /town or postcode/i);
  });
  test("inline 'Next steps include…' lists are stripped from replies", () => {
    const out = enforceReplyDiscipline({
      ...base,
      reply: "You have the will, which is key. Next steps include checking probate, contacting the registry, and getting advice.",
      turnCount: 5,
      hasLocation: true,
      hasNation: true,
    });
    assert.equal(out.reply, "You have the will, which is key.");
  });
});

describe("Vague escalation shows once", () => {
  test("escalation fires on the second vague answer, and never again", () => {
    assert.equal(shouldEscalateVague(1, true), true);
    assert.equal(shouldEscalateVague(2, true, true), false);
    assert.equal(shouldEscalateVague(3, true, true), false);
  });
  test("after escalation, a vague answer gets no further probing question", () => {
    const out = enforceReplyDiscipline({
      reply: "That's okay. Is it about money, property or relationships?",
      quickReplies: ["Money", "Property"],
      turnCount: 4,
      hasChecklist: false,
      hasLocation: false,
      hasNation: false,
      hasDeadline: false,
      routing: { ...ROUTING_OFF, needsFreeAdvice: true },
      currentIsVague: true,
      escalated: false,
      alreadyEscalated: true,
    });
    assert.doesNotMatch(out.reply, /\?/);
    assert.deepEqual(out.quickReplies, []);
  });
});

describe("Direct solicitor ask", () => {
  test("is detected (including plurals) and a minimal summary with solicitor help is shown", () => {
    assert.equal(isExplicitPersonRequest("can I speak with a solicitor? I am in Tunbridge Wells"), true);
    assert.equal(isExplicitPersonRequest("I need a solicitors help"), true);
    const routing = enforceHelpRouting({
      story: "can I speak with a solicitor? I am in Tunbridge Wells",
      latestMessage: "can I speak with a solicitor? I am in Tunbridge Wells",
      area: "other",
    });
    assert.equal(routing.needsSolicitor, true);
    assert.equal(routing.needsFreeAdvice, true);
    const summary = buildNeutralCaseSummary({
      modelSummary: { headline: "Wants to speak with a solicitor", userGoal: "Speak with a solicitor" } as CaseSummary,
      facts: { location: "Tunbridge Wells" },
      area: "other",
      nation: "england",
      story: "can I speak with a solicitor? I am in Tunbridge Wells",
      routing,
    });
    assert.equal(summary.headline, "Wants to speak with a solicitor");
    assert.equal(shouldShowCaseSummary(summary), true);
  });
});

describe("Advice guard: legal steps and rights stated as fact", () => {
  const cases = [
    "Without a court order, you'll need to apply for a child arrangements order to formalise contact.",
    "You need to apply to the probate registry.",
    "Not being married doesn't affect your parental rights to see your children.",
    "You are entitled to half the house.",
  ];
  for (const c of cases) {
    test(`flags and rewrites: ${c.slice(0, 50)}`, () => {
      assert.equal(checkNoMeritsLanguage(c).safe, false);
      const out = sanitiseMeritsLanguage(c);
      assert.equal(checkNoMeritsLanguage(out).safe, true);
      assert.match(out, /An adviser can explain whether/);
    });
  }
  test("'applying for a … order' is rewritten as a whole sentence (no nested rewrite)", () => {
    const out = sanitiseMeritsLanguage("A mediator can explain whether applying for a child arrangements order is needed. Keep notes.");
    assert.equal(out, "A mediator can explain whether a child arrangements order is an option. Keep notes.");
    assert.equal(checkNoMeritsLanguage(out).safe, true);
  });
  test("'you might need to apply to the court' and 'consider applying to the court' are caught", () => {
    for (const c of [
      "You might need to apply to the court for help if the executor cannot be found.",
      "Consider applying to the court for a grant of probate if the executor is missing",
    ]) {
      assert.equal(checkNoMeritsLanguage(c).safe, false, c);
      assert.equal(sanitiseMeritsLanguage(c), "An adviser can explain whether this applies to you.");
    }
  });
  test("leaves neutral signposting alone", () => {
    const ok = "A free adviser can explain your rights. Gather the will and any letters.";
    assert.equal(checkNoMeritsLanguage(ok).safe, true);
    assert.equal(sanitiseMeritsLanguage(ok), ok);
  });
});
