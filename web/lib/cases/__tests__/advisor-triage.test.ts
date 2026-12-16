/** Run with: npm run test:advisor */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { TurnResponseSchema, HelpRoutingSchema, CaseSummarySchema } from "../advocate-schema";
import {
  buildNeutralCaseSummary,
  classifyCaseArea,
  enforceHelpRouting,
  enforceReplyDiscipline,
  groundChecklist,
  hashChecklistItem,
  isExplicitPersonRequest,
  isSmallTalk,
  isVagueAnswer,
  shouldEscalateVague,
  shouldShowCaseSummary,
  shouldShowPlan,
} from "../advisor-rules";
import {
  checkNoMeritsLanguage,
  sanitiseMeritsLanguage,
} from "../../safety/reply-safety";
import {
  filterOffTopicProbateServices,
  freeServicesForKind,
  isWillsProbateStory,
} from "../free-services";
import type { CaseFacts, CaseSummary, HelpRouting } from "../advocate-types";

describe("Schema validation & defaults (helpRouting, caseSummary, checklist, quickReplies)", () => {
  test("TurnResponseSchema accepts new fields and preprocesses malformed values safely", () => {
    const parsed = TurnResponseSchema.safeParse({
      reply: "I hear how stressful this estate dispute is.",
      updatedFacts: {
        location: "Leeds",
        stepsAlreadyTaken: "Spoke to Citizens Advice",
        vagueTurns: 1,
      },
      confidence: "high",
      shouldResearch: false,
      shouldFindHelp: true,
      checklist: ["Check the probate registry", "Gather a copy of the will"],
      quickReplies: ["Probate has not been granted yet", "Not sure"],
      helpRouting: {
        needsFreeAdvice: false,
        needsMediator: true,
        needsSolicitor: true,
        urgency: "urgent",
        reasons: ["Contested probate between relatives"],
      },
      caseSummary: {
        headline: "Dispute over late mother's estate",
        category: { area: "wills-probate", subtype: "contested_will", nation: "england" },
        parties: [{ role: "User" }, { role: "Sibling", relationship: "estranged executor" }],
        keyFacts: ["Mother died recently", "Will leaves estate to sibling", "User is estranged"],
        timeline: [{ date: "Last month", event: "Mother died" }],
        documents: { have: ["Death certificate"], missing: ["Copy of the will"] },
        unknowns: ["Whether probate has been granted"],
        userGoal: "Clarify entitlement and challenge if needed",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: ["Spoke to Citizens Advice"],
        suggestedHelp: ["free-advice", "mediator", "solicitor"],
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.checklist?.length, 2);
      assert.equal(parsed.data.quickReplies?.length, 2);
      assert.equal(parsed.data.helpRouting?.needsSolicitor, true);
      assert.equal(parsed.data.caseSummary?.category.area, "wills-probate");
      assert.deepEqual(parsed.data.updatedFacts.stepsAlreadyTaken, ["Spoke to Citizens Advice"]);
    }
  });

  test("HelpRoutingSchema and CaseSummarySchema handle malformed / partial inputs without throwing", () => {
    const hr = HelpRoutingSchema.safeParse({
      needsFreeAdvice: "yes",
      needsSolicitor: true,
      urgency: "nonsense",
      reasons: "single string reason",
    });
    assert.equal(hr.success, true);
    if (hr.success) {
      assert.equal(hr.data.urgency, "standard");
      assert.deepEqual(hr.data.reasons, ["single string reason"]);
    }

    const cs = CaseSummarySchema.safeParse({
      headline: null,
      category: { area: "unknown_area", nation: "England" },
      keyFacts: "One fact as string",
      documents: null,
    });
    assert.equal(cs.success, true);
    if (cs.success) {
      assert.equal(cs.data.category.area, "other");
      assert.equal(cs.data.category.nation, "England");
      assert.deepEqual(cs.data.keyFacts, ["One fact as string"]);
      assert.deepEqual(cs.data.documents, { have: [], missing: [] });
    }
  });
});

describe("Deterministic routing, verb 'will' safety, and display gating", () => {
  test("'He will evict me' routes to housing (not wills-probate) and gets housing free services", () => {
    const story = "He will evict me next month if I don't pay the disputed increase.";
    assert.equal(classifyCaseArea(story), "housing");
    assert.equal(isWillsProbateStory(story), false);
    const services = freeServicesForKind("housing", story, "england");
    assert.ok(services.some((s) => /shelter/i.test(s.name)));
    assert.ok(!services.some((s) => /probate registry/i.test(s.name)));
  });

  test("'I will be dismissed' routes to employment (not wills-probate)", () => {
    const story = "I will be dismissed on Friday after raising a grievance.";
    assert.equal(classifyCaseArea(story), "employment");
    assert.equal(isWillsProbateStory(story), false);
  });

  test("estranged sibling estate dispute -> mediator + solicitor + free advice", () => {
    const story =
      "My mother died and my estranged brother is the executor of the will. He is refusing to share the will or estate details.";
    const area = classifyCaseArea(story);
    assert.equal(area, "wills-probate");

    const routing = enforceHelpRouting({
      story,
      latestMessage: story,
      area,
    });
    assert.equal(routing.needsMediator, true);
    assert.equal(routing.needsSolicitor, true);
    assert.equal(routing.needsFreeAdvice, true);
  });

  test("Section 21 eviction notice -> legal-aid solicitor + free advice (including Shelter)", () => {
    const story =
      "My landlord served me a Section 21 eviction notice yesterday giving me two months to leave.";
    const area = classifyCaseArea(story);
    assert.equal(area, "housing");

    const routing = enforceHelpRouting({
      story,
      latestMessage: story,
      area,
    });
    assert.equal(routing.needsSolicitor, true);
    assert.equal(routing.legalAidOnly, true);
    assert.equal(routing.needsFreeAdvice, true);

    const freeServices = freeServicesForKind("housing", story, "england");
    assert.ok(
      freeServices.some((s) => /shelter/i.test(s.name)),
      "Expected Shelter in housing free services",
    );
  });

  test("child arrangements dispute -> mediator + MIAM + free advice", () => {
    const story =
      "My ex-partner and I cannot agree on child arrangements for our daughter over the school holidays.";
    const area = classifyCaseArea(story);
    assert.equal(area, "family");

    const routing = enforceHelpRouting({
      story,
      latestMessage: story,
      area,
    });
    assert.equal(routing.needsMediator, true);
    assert.equal(routing.miamApplies, true);
    assert.equal(routing.needsFreeAdvice, true);
  });

  test("small talk 'hello how are you' and 'hello how are you today' do NOT trigger plan card", () => {
    for (const msg of ["hello how are you", "hello how are you today", "hi there mate"]) {
      assert.equal(isSmallTalk(msg), true, `Expected small talk: ${msg}`);
      const routing = enforceHelpRouting({
        story: msg,
        latestMessage: msg,
        area: "other",
      });
      const show = shouldShowPlan({
        latestMessage: msg,
        story: msg,
        area: "other",
        helpRouting: routing,
        checklist: [],
      });
      assert.equal(show, false);
    }
  });

  test("solicitor pairing invariant: needsSolicitor always forces needsFreeAdvice", () => {
    const routing = enforceHelpRouting({
      story: "A company is threatening to sue me for £20,000.",
      latestMessage: "Can you help?",
      area: "debt",
      modelRouting: {
        needsFreeAdvice: false,
        needsMediator: false,
        needsSolicitor: true,
        urgency: "standard",
        reasons: [],
      },
    });
    assert.equal(routing.needsSolicitor, true);
    assert.equal(routing.needsFreeAdvice, true);
  });

  test("explicit 'can I speak with a solicitor?' triggers same-turn solicitor + free advice routing", () => {
    const msg = "can I speak with a solicitor?";
    assert.equal(isExplicitPersonRequest(msg), true);
    const routing = enforceHelpRouting({
      story: "I have a problem with a boundary fence.\ncan I speak with a solicitor?",
      latestMessage: msg,
      area: "housing",
    });
    assert.equal(routing.needsSolicitor, true);
    assert.equal(routing.needsFreeAdvice, true);
  });

  test("routing stays sticky past 10 messages when priorRouting is passed", () => {
    const turn1Routing = enforceHelpRouting({
      story: "My estranged sister is executor of my dad's will in Manchester and refuses to share it.",
      latestMessage: "My estranged sister is executor of my dad's will in Manchester and refuses to share it.",
      area: "wills-probate",
    });
    assert.equal(turn1Routing.needsMediator, true);
    assert.equal(turn1Routing.needsSolicitor, true);

    // Turn 14: only short recent messages visible, model forgets mediator/solicitor
    const turn14Routing = enforceHelpRouting({
      story: "Okay, I understand.\nThanks, what should I bring to the meeting?",
      latestMessage: "Thanks, what should I bring to the meeting?",
      area: "wills-probate",
      priorRouting: turn1Routing,
      priorArea: "wills-probate",
      modelRouting: {
        needsFreeAdvice: true,
        needsMediator: false,
        needsSolicitor: false,
        urgency: "standard",
        reasons: [],
      },
    });
    assert.equal(turn14Routing.needsMediator, true);
    assert.equal(turn14Routing.needsSolicitor, true);
    assert.equal(turn14Routing.needsFreeAdvice, true);
  });
});

describe("Incremental CaseSummary merge, reply discipline, and grounding", () => {
  test("CaseSummary merges incrementally: moves death certificate from missing to have and preserves parties + mediator", () => {
    const routing: HelpRouting = {
      needsFreeAdvice: true,
      needsMediator: true,
      needsSolicitor: true,
      urgency: "standard",
      reasons: ["Dispute with a family member over an estate"],
    };

    const turn1Summary = buildNeutralCaseSummary({
      story: "My father died and my estranged brother is executor of his will.",
      area: "wills-probate",
      nation: "england",
      facts: { location: "Leeds" },
      routing,
      modelSummary: {
        headline: "Estate dispute with estranged brother",
        category: { area: "wills-probate", subtype: "contested will", nation: "England" },
        parties: [
          { role: "User" },
          { role: "Brother", relationship: "estranged sibling and executor" },
        ],
        keyFacts: ["Father died recently", "User is estranged from brother"],
        timeline: [{ date: "March", event: "Father passed away" }],
        documents: { have: [], missing: ["Death certificate", "Copy of the will"] },
        unknowns: ["Whether probate has been granted"],
        userGoal: "Check validity of the will",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice", "mediator", "solicitor"],
      },
    });

    // Turn 2: user confirms having the death certificate, but model omits User party, estranged, and mediator
    const turn2Summary = buildNeutralCaseSummary({
      story:
        "My father died and my estranged brother is executor of his will.\nI have the death certificate already, just not the will.",
      area: "wills-probate",
      nation: "england",
      facts: { location: "Leeds", documentsHeld: ["Death certificate"] },
      routing,
      priorSummary: turn1Summary,
      modelSummary: {
        headline: "Estate dispute",
        category: { area: "wills-probate", nation: "England" },
        parties: [{ role: "Brother" }],
        keyFacts: ["User has death certificate"],
        timeline: [],
        documents: { have: ["Death certificate"], missing: ["Death certificate", "Copy of the will"] },
        unknowns: [],
        userGoal: "",
        urgency: "standard",
        deadlines: [],
        stepsAlreadyTaken: [],
        suggestedHelp: ["free-advice"],
      },
    });

    assert.ok(
      turn2Summary.documents.have.some((d) => /death certificate/i.test(d)),
      "Expected Death certificate in documents.have",
    );
    assert.ok(
      !turn2Summary.documents.missing.some((d) => /death certificate/i.test(d)),
      "Expected Death certificate removed from documents.missing",
    );
    assert.ok(
      turn2Summary.documents.missing.some((d) => /copy of the will/i.test(d)),
      "Expected Copy of the will still in documents.missing",
    );
    assert.ok(
      turn2Summary.parties.some((p) => /user/i.test(p.role)),
      "Expected User party preserved",
    );
    assert.ok(
      turn2Summary.parties.some((p) => /estranged/i.test(p.relationship || "")),
      "Expected estranged relationship preserved",
    );
    assert.ok(
      turn2Summary.suggestedHelp.includes("mediator"),
      "Expected mediator suggestion preserved",
    );
  });

  test("enforceReplyDiscipline trims >80 words, strips repeated checklists, stops post-turn-2 questions, and adds vague shaping options", () => {
    const routing: HelpRouting = {
      needsFreeAdvice: true,
      needsMediator: false,
      needsSolicitor: true,
      urgency: "standard",
      reasons: [],
    };
    const longWithChecklist =
      "I hear how stressful this probate dispute is for you. " +
      "Here is an overview of the general process in England and Wales so you know what to gather before speaking to a free adviser or solicitor. " +
      "Checklist:\n1. Order a copy of the will\n2. Check the probate registry\n3. Call Citizens Advice\n" +
      "Have you spoken to your brother recently? What town or postcode are you based in?";

    const res = enforceReplyDiscipline({
      reply: longWithChecklist,
      quickReplies: ["Yes", "No"],
      turnCount: 4,
      hasChecklist: true,
      hasLocation: true,
      hasNation: true,
      hasDeadline: true,
      routing,
      currentIsVague: false,
      escalated: false,
    });

    assert.ok(res.reply.split(/\s+/).length <= 80, "Expected reply <= 80 words");
    assert.doesNotMatch(res.reply, /Checklist:|1\. Order/i);
    assert.doesNotMatch(res.reply, /\?$/);
    assert.deepEqual(res.quickReplies, []);

    // Vague shaping adds None of these + Not sure
    const vagueRes = enforceReplyDiscipline({
      reply: "Which of these is closest to your situation?",
      quickReplies: ["Landlord kept deposit", "Eviction notice"],
      turnCount: 2,
      hasChecklist: false,
      hasLocation: false,
      hasNation: true,
      hasDeadline: false,
      routing,
      currentIsVague: true,
      escalated: false,
    });
    assert.ok(vagueRes.quickReplies.includes("None of these"));
    assert.ok(vagueRes.quickReplies.includes("Not sure"));
  });

  test("2 vague answers -> escalation fires and produces neutral summary without further probing", () => {
    assert.equal(isVagueAnswer("I don't know"), true);
    assert.equal(isVagueAnswer("not sure"), true);
    assert.equal(shouldEscalateVague(0, true), false);
    assert.equal(shouldEscalateVague(1, true), true);

    const routing = enforceHelpRouting({
      story: "Something happened at work\nI don't know\nnot sure",
      latestMessage: "not sure",
      area: "employment",
    });
    const summary = buildNeutralCaseSummary({
      story: "Something happened at work",
      area: "employment",
      nation: "england",
      facts: { location: "Bristol", vagueTurns: 2, escalatedToSummary: true },
      routing,
    });
    assert.equal(shouldShowCaseSummary(summary, true), true);
    assert.ok(summary.headline.length > 0);
    assert.ok(summary.suggestedHelp.length > 0);
  });

  test("groundChecklist requires >=2 overlapping meaningful tokens and drops already-taken steps; hashChecklistItem is stable", () => {
    const kept = groundChecklist({
      items: [
        "Contact Citizens Advice for free initial guidance",
        "Check whether a grant of probate has been issued",
        "Hire a private probate detective in Switzerland",
      ],
      stepsAlreadyTaken: ["Contact Citizens Advice"],
      groundingCorpus: [
        "Check whether a grant of probate has been issued at the Probate Registry.",
        "Citizens Advice",
        "Probate Registry helpline",
      ],
    });
    assert.equal(kept.length, 1);
    assert.match(kept[0]!, /grant of probate/i);

    assert.equal(
      hashChecklistItem("Check the probate registry"),
      hashChecklistItem("  check the   probate registry  "),
    );
  });
});

describe("No-merits / no-legal-advice guard (reply, checklist, and summary)", () => {
  test("detects prohibited merits and directive legal-step phrases and sanitises them", () => {
    const samples = [
      "You have a strong case against the executor.",
      "You will win if you take this to court.",
      "Your claim is likely to succeed under the Act.",
      "You should sue them immediately.",
      "You must prepare to leave or negotiate with the landlord.",
      "Consider applying for a child arrangements order right away.",
    ];
    for (const s of samples) {
      const check = checkNoMeritsLanguage(s);
      assert.equal(check.safe, false, `Expected merits guard to flag: ${s}`);
      assert.equal(check.flag, "merits_language");
      const cleaned = sanitiseMeritsLanguage(s);
      assert.equal(
        checkNoMeritsLanguage(cleaned).safe,
        true,
        `Expected sanitised text to pass: ${cleaned}`,
      );
    }
    const rephrased = sanitiseMeritsLanguage("Consider applying for a child arrangements order");
    assert.match(rephrased, /a solicitor or adviser can explain your options on/i);
  });
});

describe("Probate free services curation and KIND vs 'kind' blurb filtering", () => {
  test("wills/probate free services include directory doors, exclude KIND charity & insolvency, and keep blurbs containing 'kind'", () => {
    const story = "My sister is contesting our father's will and probate has not been granted.";
    const list = freeServicesForKind("general", story, "england");
    const names = list.map((s) => s.name).join(" | ");
    assert.match(names, /Citizens Advice/i);
    assert.match(names, /Probate Registry/i);
    assert.match(names, /Law Society/i);
    assert.match(names, /LawWorks/i);

    const filtered = filterOffTopicProbateServices(
      [
        { id: "insolv", name: "Company Insolvency Scheme", blurb: "Insolvency help" },
        { id: "kind-uk", name: "KIND UK", blurb: "Kids in Need of Defense" },
        { id: "ca", name: "Citizens Advice", blurb: "A kind and supportive service for wills and probate" },
      ],
      story,
    );
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]!.id, "ca");
  });
});

describe("14-message probate transcript fixture (case_mwm6fti5_medv80eu) with stubbed model", () => {
  test("<=6 questions across 14 turns, <=80 words, sticky routing past turn 10, accurate merged summary", () => {
    const fixtureTurns: Array<{
      user: string;
      stubModel: {
        reply: string;
        checklist?: string[];
        quickReplies?: string[];
        factsPatch?: Partial<CaseFacts>;
        modelSummary?: Partial<CaseSummary>;
        modelRouting?: Partial<HelpRouting>;
      };
    }> = [
      {
        user: "My dad passed away recently and my estranged sister is saying she is the sole beneficiary of his will.",
        stubModel: {
          reply:
            "I hear how difficult it is dealing with your dad's passing alongside a dispute over his will. In England and Wales, you can check whether probate has been granted and gather key records before deciding next steps. Has probate been granted yet?",
          checklist: [
            "Check whether a grant of probate has been issued at the Probate Registry",
            "Gather a copy of the death certificate and any earlier wills",
          ],
          quickReplies: ["Probate not granted yet", "Probate already granted", "Not sure"],
          factsPatch: { parties: ["User", "Estranged sister (executor)"] },
          modelSummary: {
            headline: "Dispute with estranged sister over late father's will",
            parties: [
              { role: "User" },
              { role: "Sister", relationship: "estranged sibling and sole beneficiary" },
            ],
            keyFacts: ["Father passed away recently", "Estranged sister claims to be sole beneficiary"],
            documents: { have: [], missing: ["Death certificate", "Copy of the will"] },
          },
        },
      },
      {
        user: "No, probate hasn't been granted yet as far as I know. I think he changed his will when he had dementia.",
        stubModel: {
          reply:
            "Concerns about capacity when a will was changed are handled under testamentary capacity rules. A contentious probate solicitor or free adviser can explain caveats and medical evidence. Do you have any medical records or the death certificate?",
          checklist: ["Check whether a grant of probate has been issued at the Probate Registry"],
          quickReplies: ["I have some records", "No records yet", "Not sure"],
          modelSummary: {
            keyFacts: ["Probate not yet granted", "Father had dementia when will was changed"],
          },
        },
      },
      {
        user: "I have the death certificate and his GP letters showing memory loss, just not a copy of the new will.",
        stubModel: {
          reply:
            "Having the death certificate and GP letters is helpful groundwork. Checklist:\n1. Keep those records safe\n2. Ask the Probate Registry\nHave you already tried speaking with your sister?",
          quickReplies: ["Yes", "No"],
          factsPatch: { documentsHeld: ["Death certificate", "GP letters showing memory loss"] },
          modelSummary: {
            documents: { have: ["Death certificate", "GP letters"], missing: ["Death certificate", "Copy of the new will"] },
          },
        },
      },
      {
        user: "She refuses to speak to me or share the will.",
        stubModel: {
          reply:
            "When an executor will not share a will, a probate search or solicitor letter is often the next step. Would you like to know about mediation too?",
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "Can I speak with a solicitor in Manchester about contesting the will?",
        stubModel: {
          reply:
            "You can speak with a contentious probate solicitor in Manchester, and check free advice doors first. What postcode are you in?",
          factsPatch: { location: "Manchester" },
          quickReplies: ["M1", "M2"],
        },
      },
      {
        user: "I want to stop probate going through until we check if the will is valid.",
        stubModel: {
          reply:
            "Entering a caveat at the Probate Registry pauses probate while enquiries are made. Consider applying for a court order if needed. Have you called Citizens Advice?",
          factsPatch: { goal: "Pause probate until the will's validity is checked" },
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "I already called Citizens Advice yesterday.",
        stubModel: {
          reply:
            "Good that you have already spoken with Citizens Advice. Next you can review the matched solicitors and mediators below. Did they give you a reference number?",
          factsPatch: { stepsAlreadyTaken: ["Called Citizens Advice"] },
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "No reference number, they just said to keep notes.",
        stubModel: {
          reply:
            "Keeping dated notes of every interaction with your sister and the GP letters is very useful for an initial solicitor consultation. Do you have any other siblings?",
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "Just the two of us.",
        stubModel: {
          reply:
            "Noted that it is just you and your sister. Your case summary is updated for handoff. Do you know roughly how much the estate is worth?",
          quickReplies: ["Under £100k", "Over £100k"],
        },
      },
      {
        user: "Roughly £250,000 including the house.",
        stubModel: {
          reply:
            "Thank you, I have added the approximate estate value to your summary. Is there a mortgage on the house?",
          factsPatch: { amounts: ["£250,000"] },
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "No mortgage, it was paid off.",
        stubModel: {
          reply:
            "Noted that the property is mortgage free. You can share the summary card below directly with a Manchester probate solicitor. Would you like to email it to yourself?",
          modelRouting: { needsFreeAdvice: true, needsMediator: false, needsSolicitor: false },
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "How much does entering a caveat cost?",
        stubModel: {
          reply:
            "A caveat application at the HMCTS Probate Registry has a small official court fee, which you can confirm on GOV.UK or via the Probate Registry helpline on 0300 303 0648. Do you want to check GOV.UK now?",
          quickReplies: ["Yes", "No"],
        },
      },
      {
        user: "Yes I will check GOV.UK tonight.",
        stubModel: {
          reply:
            "That sounds like a practical step. Your checklist and Manchester matches stay saved here whenever you are ready. Anything else I can clarify?",
          quickReplies: ["No thanks"],
        },
      },
      {
        user: "Thanks, what should I bring to the first solicitor call?",
        stubModel: {
          reply:
            "Bring your case summary, the death certificate, the GP letters, and any notes of dates when the will was changed. Ready to download the PDF?",
          modelRouting: { needsFreeAdvice: true, needsMediator: false, needsSolicitor: false },
          quickReplies: ["Download PDF"],
        },
      },
    ];

    let fullStory = "";
    let priorRouting: HelpRouting | null = null;
    let priorSummary: CaseSummary | null = null;
    let facts: CaseFacts = {};
    let hasChecklist = false;
    let questionsAsked = 0;

    for (let i = 0; i < fixtureTurns.length; i += 1) {
      const turnNum = i + 1;
      const t = fixtureTurns[i]!;
      fullStory = fullStory ? `${fullStory}\n${t.user}` : t.user;

      facts = {
        ...facts,
        ...(t.stubModel.factsPatch || {}),
        documentsHeld: Array.from(
          new Set([...(facts.documentsHeld || []), ...(t.stubModel.factsPatch?.documentsHeld || [])]),
        ),
        stepsAlreadyTaken: Array.from(
          new Set([
            ...(facts.stepsAlreadyTaken || []),
            ...(t.stubModel.factsPatch?.stepsAlreadyTaken || []),
          ]),
        ),
      };

      const priorArea = priorSummary?.category?.area ?? null;
      const area = classifyCaseArea(fullStory, priorArea);
      const routing = enforceHelpRouting({
        story: fullStory,
        latestMessage: t.user,
        area,
        facts,
        modelRouting: t.stubModel.modelRouting,
        priorRouting,
        priorArea,
      });

      const summary = buildNeutralCaseSummary({
        story: fullStory,
        area,
        nation: "england",
        facts,
        routing,
        priorSummary,
        modelSummary: t.stubModel.modelSummary as CaseSummary | undefined,
      });

      const sanitisedReply = sanitiseMeritsLanguage(t.stubModel.reply);
      const disciplined = enforceReplyDiscipline({
        reply: sanitisedReply,
        quickReplies: t.stubModel.quickReplies,
        turnCount: turnNum,
        hasChecklist,
        hasLocation: Boolean(facts.location),
        hasNation: true,
        hasDeadline: false,
        routing,
        currentIsVague: false,
        escalated: false,
        clientWillAskLocation: (routing.needsSolicitor || routing.needsMediator) && !facts.location,
      });

      assert.ok(
        disciplined.reply.split(/\s+/).length <= 80,
        `Turn ${turnNum} exceeded 80 words`,
      );
      assert.doesNotMatch(disciplined.reply, /Checklist:|1\. Keep/i);
      assert.equal(checkNoMeritsLanguage(disciplined.reply).safe, true);

      if (disciplined.reply.includes("?")) {
        questionsAsked += 1;
      }

      if (t.stubModel.checklist?.length) hasChecklist = true;
      priorRouting = routing;
      priorSummary = summary;
    }

    assert.ok(questionsAsked <= 6, `Expected <= 6 questions across 14 turns, got ${questionsAsked}`);
    assert.equal(priorRouting?.needsMediator, true, "Expected mediator routing sticky through turn 14");
    assert.equal(priorRouting?.needsSolicitor, true, "Expected solicitor routing sticky through turn 14");
    assert.equal(priorRouting?.needsFreeAdvice, true, "Expected free advice sticky through turn 14");
    assert.ok(
      priorSummary?.documents.have.some((d) => /death certificate/i.test(d)),
      "Expected death certificate in documents.have at turn 14",
    );
    assert.ok(
      !priorSummary?.documents.missing.some((d) => /death certificate/i.test(d)),
      "Expected death certificate NOT in documents.missing at turn 14",
    );
    assert.ok(
      priorSummary?.parties.some((p) => /user/i.test(p.role)),
      "Expected User party preserved through turn 14",
    );
    assert.ok(
      priorSummary?.suggestedHelp.includes("mediator"),
      "Expected mediator preserved in suggestedHelp through turn 14",
    );
  });
});
