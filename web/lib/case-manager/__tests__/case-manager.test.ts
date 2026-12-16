/**
 * Case Manager tests: gating, mode guardrails, caps, approval flow, inbound parsing.
 * Pure tests run anywhere. DB tests need a THROWAWAY Postgres with all migrations applied:
 *   TEST_ACCOUNTS_DATABASE_URL=postgresql://...@127.0.0.1:5433/cm_test npm run test:case-manager
 * Never point TEST_ACCOUNTS_DATABASE_URL at production.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.USER_SESSION_SECRET = process.env.USER_SESSION_SECRET || "test-session-secret";
const TEST_DB = process.env.TEST_ACCOUNTS_DATABASE_URL?.trim();
if (TEST_DB) {
  if (/neon\.tech|amazonaws/i.test(TEST_DB)) throw new Error("Refusing to run DB tests against a hosted DB");
  process.env.ACCOUNTS_DATABASE_URL = TEST_DB;
  process.env.DATABASE_URL = TEST_DB;
  delete process.env.ACCOUNTS_WS_PROXY;
}
// Never send real email in tests.
process.env.CASE_MANAGER_SEND_ENABLED = "false";
delete process.env.CASE_MANAGER_ALLOW_REAL_RECIPIENTS;

import { checkSend, canChooseMode, initialDraftState, subscriptionIsActive, workingDaysBetween, containsCommitment, type SendCheckInput } from "@/lib/case-manager/rules";
import { recipientAllowed, shortIdFromAddress, inboxAddressFor } from "@/lib/case-manager/config";
import { signLink, verifyLink } from "@/lib/case-manager/tokens";
import { parseInbound, emailAddressOf } from "@/lib/case-manager/inbound-parse";
import { deterministicFlags, ruleClassify } from "@/lib/case-manager/classify";
import { verifySvixSignature } from "@/lib/case-manager/webhook-verify";
import { enquiryEmail } from "@/lib/case-manager/templates";
import { buildShortlist } from "@/lib/case-manager/shortlist";

const base: SendCheckInput = {
  mode: "approval",
  kind: "enquiry",
  caseStatus: "active",
  agentPaused: false,
  subscriptionActive: true,
  hasSignedAuthority: true,
  serviceApproved: true,
  serviceHasEmail: true,
  approvalStatus: "pending",
  sendAfter: null,
  now: new Date("2026-12-15T10:00:00Z"),
  servicesContactedThisMonth: 0,
  serviceAlreadyContactedThisMonth: false,
  emailsSentThisMonth: 0,
  enquiriesToServiceLast24h: 0,
  sentToServiceLast24h: 0,
};

describe("feature gate", () => {
  it("only active or trialing subscriptions unlock Case Manager", () => {
    assert.equal(subscriptionIsActive("active", null), true);
    assert.equal(subscriptionIsActive("trialing", null), true);
    for (const s of ["canceled", "past_due", "incomplete", "unpaid", null, undefined]) assert.equal(subscriptionIsActive(s, null), false, String(s));
  });
  it("an expired period ends access", () => {
    assert.equal(subscriptionIsActive("active", new Date("2026-12-01T00:00:00Z"), new Date("2026-12-15T00:00:00Z")), false);
  });
});

describe("Approval mode", () => {
  it("waits for the client's approval", () => {
    assert.deepEqual(checkSend(base), { action: "wait", reason: "awaiting_client_approval" });
  });
  it("sends once approved or edited", () => {
    assert.deepEqual(checkSend({ ...base, approvalStatus: "approved" }), { action: "send", approval: "approved" });
    assert.deepEqual(checkSend({ ...base, approvalStatus: "edited" }), { action: "send", approval: "edited" });
  });
  it("never sends a rejected draft, even in Self Driving", () => {
    assert.equal(checkSend({ ...base, approvalStatus: "rejected" }).action, "block");
    assert.equal(checkSend({ ...base, mode: "self_driving", approvalStatus: "rejected" }).action, "block");
  });
  it("drafts start pending", () => {
    assert.deepEqual(initialDraftState("approval", "enquiry", true, base.now), { status: "draft", approvalStatus: "pending", sendAfter: null });
  });
});

describe("Self Driving guardrails", () => {
  const sd: SendCheckInput = { ...base, mode: "self_driving", approvalStatus: "auto" };
  it("holds the first contact for 15 minutes", () => {
    const init = initialDraftState("self_driving", "enquiry", true, base.now);
    assert.equal(init.status, "held");
    assert.equal(init.sendAfter!.getTime() - base.now.getTime(), 15 * 60 * 1000);
    assert.deepEqual(checkSend({ ...sd, sendAfter: init.sendAfter }), { action: "wait", reason: "first_contact_hold" });
    assert.deepEqual(checkSend({ ...sd, sendAfter: init.sendAfter, now: new Date(base.now.getTime() + 16 * 60 * 1000) }), { action: "send", approval: "auto" });
  });
  it("only contacts services the client approved", () => {
    assert.deepEqual(checkSend({ ...sd, serviceApproved: false }), { action: "block", reason: "service_not_approved" });
  });
  it("needs a signed authority", () => {
    assert.deepEqual(checkSend({ ...sd, hasSignedAuthority: false }), { action: "block", reason: "authority_not_signed" });
  });
  it("a paused agent sends nothing automatic", () => {
    assert.deepEqual(checkSend({ ...sd, agentPaused: true }), { action: "block", reason: "agent_paused" });
    assert.equal(checkSend({ ...sd, agentPaused: true, approvalStatus: "approved" }).action, "send");
  });
  it("Self Driving requires the extra tick box", () => {
    assert.equal(canChooseMode("self_driving", false).ok, false);
    assert.equal(canChooseMode("self_driving", true).ok, true);
    assert.equal(canChooseMode("approval", false).ok, true);
  });
  it("detects commitments the agent must never make", () => {
    assert.equal(containsCommitment("We accept the appointment on Tuesday"), true);
    assert.equal(containsCommitment("Could you let us know your earliest appointment?"), false);
  });
});

describe("caps and subscription", () => {
  const ok: SendCheckInput = { ...base, approvalStatus: "approved" };
  it("blocks without an active subscription", () => {
    assert.deepEqual(checkSend({ ...ok, subscriptionActive: false }), { action: "block", reason: "subscription_inactive" });
  });
  it("caps 30 emails per case per month", () => {
    assert.deepEqual(checkSend({ ...ok, emailsSentThisMonth: 30 }), { action: "block", reason: "monthly_email_cap" });
  });
  it("caps 10 services per case per month", () => {
    assert.deepEqual(checkSend({ ...ok, servicesContactedThisMonth: 10 }), { action: "block", reason: "monthly_service_cap" });
    assert.equal(checkSend({ ...ok, servicesContactedThisMonth: 10, serviceAlreadyContactedThisMonth: true }).action, "send");
  });
  it("at most one email per service per day", () => {
    assert.deepEqual(checkSend({ ...ok, kind: "follow_up", sentToServiceLast24h: 1 }), { action: "block", reason: "already_emailed_service_today" });
  });
  it("at most one new enquiry per service per day across clients", () => {
    assert.equal(checkSend({ ...ok, enquiriesToServiceLast24h: 1 }).action, "wait");
  });
});

describe("email safety", () => {
  it("blocks non-test recipients outside production", () => {
    assert.equal(recipientAllowed("solicitor@real-firm.co.uk"), false);
    assert.equal(recipientAllowed("Law Centre <advice@example.org>"), true);
    assert.equal(recipientAllowed("x@test.resend.dev") || recipientAllowed("x@resend.dev"), true);
  });
  it("maps case addresses", () => {
    const addr = inboxAddressFor("abc123def4");
    assert.equal(addr, "cases+lsabc123def4@legalshaman.com");
    assert.equal(shortIdFromAddress('"Case" <' + addr + ">"), "abc123def4");
    assert.equal(shortIdFromAddress("someone@example.com"), null);
    // Legacy local-part still parses during cutover.
    assert.equal(shortIdFromAddress("case-abc123def4@cases.legalshaman.com"), "abc123def4");
  });
  it("signed links verify and reject tampering", () => {
    const t = signLink({ a: "pause", c: "case1" });
    assert.equal(verifyLink(t)?.c, "case1");
    assert.equal(verifyLink(t.slice(0, -2) + "xx"), null);
    assert.equal(verifyLink(signLink({ a: "pause", c: "case1" }, -1000)), null);
  });
  it("enquiry template has the disclaimer and never the raw chat marker", () => {
    const e = enquiryEmail({ shortId: "abc123", serviceName: "Law Centre", clientName: "Jane Doe", area: "housing", town: "Hastings", caseSummaryText: "Headline: x\n- behind on rent", availability: null, contactPreference: "inbox_only", clientEmail: "jane@example.com" });
    assert.match(e.subject, /ref LS-ABC123/);
    assert.match(e.body, /not a law firm/);
    assert.match(e.body, /Jane D\./);
    assert.doesNotMatch(e.body, /jane@example.com/);
  });
});

describe("inbound", () => {
  it("parses Resend Inbound payloads", () => {
    const m = parseInbound({ type: "email.received", data: { from: "Advice <a@example.org>", to: ["case-abc123@cases.legalshaman.com"], subject: "Re: enquiry", text: "We can see you Tuesday 10am", message_id: "<m1@x>", headers: [{ name: "In-Reply-To", value: "<p1@x>" }] } });
    assert.equal(m?.to[0], "case-abc123@cases.legalshaman.com");
    assert.equal(m?.inReplyTo, "<p1@x>");
    assert.equal(emailAddressOf(m!.from), "a@example.org");
  });
  it("parses Cloudflare worker payloads", () => {
    const m = parseInbound({ from: "a@example.org", to: "case-abc123@cases.legalshaman.com", subject: "s", text: "hello" });
    assert.equal(m?.text, "hello");
  });
  it("flags safeguarding, deadlines, money and new personal data", () => {
    assert.ok(deterministicFlags("My partner threatened to kill me").includes("safeguarding"));
    assert.ok(deterministicFlags("The court hearing is on Friday, deadline applies").includes("urgent_or_deadline"));
    assert.ok(deterministicFlags("Please send your proof of income and date of birth").includes("new_personal_data"));
    assert.equal(ruleClassify("Unfortunately we are unable to help with this").classification, "declined");
    assert.equal(ruleClassify("We can offer an appointment on Tuesday at 10am").classification, "appointment_offered");
  });
  it("verifies Svix signatures", () => {
    const secret = "whsec_" + Buffer.from("0123456789abcdef").toString("base64");
    const body = '{"a":1}';
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = "v1," + createHmac("sha256", Buffer.from("0123456789abcdef")).update("msg_1." + ts + "." + body).digest("base64");
    assert.equal(verifySvixSignature({ secret, id: "msg_1", timestamp: ts, signature: sig, body }), true);
    assert.equal(verifySvixSignature({ secret, id: "msg_1", timestamp: ts, signature: sig, body: "{}" }), false);
  });
});

describe("shortlist", () => {
  it("orders free advice, legal aid, mediators, then solicitors", () => {
    const list = buildShortlist({
      state: {
        actionPlan: {
          freeServices: [{ id: "cab", name: "Citizens Advice" }],
          matchedSolicitors: [{ id: "s1", name: "Paid LLP" }, { id: "s2", name: "Legal Aid LLP", legalAid: true }],
          matchedMediators: [{ id: "m1", name: "Mediation Co" }],
        },
      },
    });
    assert.deepEqual(list.map((s) => s.tier), ["free", "legal_aid", "mediator", "solicitor"]);
  });
});

describe("working days", () => {
  it("skips weekends", () => {
    // Fri 11 Dec 2026 -> Wed 16 Dec 2026 = 3 working days
    assert.equal(workingDaysBetween(new Date("2026-12-11T09:00:00Z"), new Date("2026-12-16T09:00:00Z")), 3);
  });
});

describe("DB flows", { skip: !TEST_DB }, () => {
  let db: typeof import("@/lib/db/accounts").accountsPrisma;
  let userId = "";
  const email = "cm-test-" + Date.now() + "@example.com";

  before(async () => {
    db = (await import("@/lib/db/accounts")).accountsPrisma;
    const u = await db.user.create({ data: { name: "Test Client", email } });
    userId = u.id;
  });
  after(async () => {
    if (userId) await db.user.delete({ where: { id: userId } }).catch(() => undefined);
  });

  async function makeCase(mode: "approval" | "self_driving") {
    const { newShortId, draftEnquiries } = await import("@/lib/case-manager/outbound");
    const shortId = newShortId();
    const mc = await db.managedCase.create({
      data: {
        shortId, userId, status: "active", mode, caseSummaryText: "- test facts", inboxAddress: inboxAddressFor(shortId),
        services: { create: [
          { providerRef: "free:a", tier: "free", name: "Advice A", email: "a-" + shortId + "@example.org", bookingMethod: "email", approved: true },
          { providerRef: "free:b", tier: "free", name: "Advice B", email: "b-" + shortId + "@example.org", bookingMethod: "email", approved: false },
          { providerRef: "free:c", tier: "free", name: "Phone C", phone: "01234", bookingMethod: "phone", approved: true },
        ] },
        authorities: { create: { version: "v", consentTextVersion: "v", authorityText: "t", textHash: "h", signedName: "Test Client", servicesConsented: [], contactPreference: "inbox_only", mode } },
      },
    });
    await draftEnquiries(mc.id);
    return mc;
  }

  it("gate: no subscription means nothing is sent", async () => {
    const { processOutbound } = await import("@/lib/case-manager/outbound");
    const mc = await makeCase("self_driving");
    const drafts = await db.caseMessage.findMany({ where: { managedCaseId: mc.id, direction: "out" } });
    assert.equal(drafts.length, 1, "only the approved service with email gets a draft");
    const r = await processOutbound(drafts[0].id, db, new Date(Date.now() + 3600_000));
    assert.equal(r.result, "block:subscription_inactive");
  });

  it("approval flow and Self Driving hold with an active subscription", async () => {
    const { processOutbound, decideDraft, runOutboundTick } = await import("@/lib/case-manager/outbound");
    await db.caseManagerSubscription.create({ data: { userId, status: "active" } });

    const a = await makeCase("approval");
    const [d] = await db.caseMessage.findMany({ where: { managedCaseId: a.id, direction: "out" } });
    assert.equal(d.approvalStatus, "pending");
    assert.equal((await processOutbound(d.id)).result, "wait:awaiting_client_approval");
    const rej = await makeCase("approval");
    const [rd] = await db.caseMessage.findMany({ where: { managedCaseId: rej.id, direction: "out" } });
    assert.equal((await decideDraft(userId, rd.id, "reject")).result, "rejected");
    assert.equal((await decideDraft(userId, d.id, "edit", "Edited body")).result, "sent:dry_run");
    const sent = await db.caseMessage.findUnique({ where: { id: d.id } });
    assert.equal(sent?.approvalStatus, "edited");
    assert.equal(sent?.status, "sent");

    const s = await makeCase("self_driving");
    const [sd] = await db.caseMessage.findMany({ where: { managedCaseId: s.id, direction: "out" } });
    assert.equal(sd.status, "held");
    assert.equal((await processOutbound(sd.id)).result, "wait:first_contact_hold");
    // cancelling during the hold
    await db.managedCase.update({ where: { id: s.id }, data: { agentPaused: true } });
    assert.equal((await processOutbound(sd.id, db, new Date(Date.now() + 3600_000))).result, "block:agent_paused");
    await db.managedCase.update({ where: { id: s.id }, data: { agentPaused: false } });
    await runOutboundTick(db, new Date(Date.now() + 3600_000));
    assert.equal((await db.caseMessage.findUnique({ where: { id: sd.id } }))?.status, "sent");
    const copies = await db.caseMessage.count({ where: { managedCaseId: s.id, direction: "to_client", kind: "agent_copy" } });
    assert.ok(copies >= 1, "client gets a copy");
  });

  it("inbound reply is matched, stored and relayed; flagged reply pauses Self Driving", async () => {
    const { handleInboundEmail } = await import("@/lib/case-manager/inbound");
    const s = await makeCase("self_driving");
    const svc = await db.caseService.findFirst({ where: { managedCaseId: s.id, approved: true, email: { not: null } } });
    const out = await handleInboundEmail({ from: svc!.email!, to: [s.inboxAddress], subject: "Re: enquiry", text: "Please send your proof of income and date of birth. The deadline is Friday.", messageId: "<in1-" + s.shortId + "@x>", inReplyTo: null, providerId: null, attachments: [] });
    assert.equal(out.result, "stored_relayed_agent_paused");
    const after = await db.managedCase.findUnique({ where: { id: s.id } });
    assert.equal(after?.agentPaused, true);
    const flagged = await db.caseMessage.count({ where: { managedCaseId: s.id, needsReview: true, direction: "in" } });
    assert.equal(flagged, 1);
  });
});

describe("reply threading", () => {
  it("builds and parses per-service reply addresses, and still accepts the plain case address", async () => {
    const { serviceReplyAddress, parseCaseAddress } = await import("@/lib/case-manager/config");
    const addr = serviceReplyAddress("abc123def4", "clxyz123456789");
    assert.equal(addr, "cases+lsabc123def4-lxyz123456789@legalshaman.com");
    assert.deepEqual(parseCaseAddress("Case <" + addr + ">"), { shortId: "abc123def4", serviceKey: "lxyz123456789" });
    assert.deepEqual(parseCaseAddress("cases+lsabc123def4@legalshaman.com"), { shortId: "abc123def4", serviceKey: null });
    assert.deepEqual(parseCaseAddress("case-abc123def4@cases.legalshaman.com"), { shortId: "abc123def4", serviceKey: null });
    assert.equal(parseCaseAddress("other@example.com"), null);
  });
  it("finds a service by its key only when unambiguous", async () => {
    const { findServiceByKey } = await import("@/lib/case-manager/inbound");
    const svcs = [{ id: "caaa111" }, { id: "cbbb222" }];
    assert.equal(findServiceByKey(svcs, "aaa111")?.id, "caaa111");
    assert.equal(findServiceByKey(svcs, "ccc333"), null);
  });
});

describe("reply threading DB", { skip: !TEST_DB }, () => {
  let db: typeof import("@/lib/db/accounts").accountsPrisma;
  let userId = "";
  const email = "cm-thread-" + Date.now() + "@example.com";
  before(async () => {
    db = (await import("@/lib/db/accounts")).accountsPrisma;
    userId = (await db.user.create({ data: { name: "Thread Client", email } })).id;
    await db.caseManagerSubscription.create({ data: { userId, status: "active" } });
  });
  after(async () => {
    if (userId) await db.user.delete({ where: { id: userId } }).catch(() => undefined);
  });

  async function twoServiceCase() {
    const { newShortId } = await import("@/lib/case-manager/outbound");
    const shortId = newShortId();
    return db.managedCase.create({
      data: {
        shortId, userId, status: "active", mode: "approval", caseSummaryText: "- t", inboxAddress: inboxAddressFor(shortId),
        services: { create: [
          { providerRef: "free:a", tier: "free", name: "Advice A", email: "ta-" + shortId + "@example.org", bookingMethod: "email", approved: true },
          { providerRef: "free:b", tier: "free", name: "Advice B", email: "tb-" + shortId + "@example.org", bookingMethod: "email", approved: true },
        ] },
      },
      include: { services: { orderBy: { providerRef: "asc" } } },
    });
  }

  it("routes a client reply on the per-service address to exactly that service, and relays use it as Reply-To", async () => {
    const { handleInboundEmail } = await import("@/lib/case-manager/inbound");
    const { serviceReplyAddress } = await import("@/lib/case-manager/config");
    const { dryRunOutbox } = await import("@/lib/case-manager/mailer");
    const mc = await twoServiceCase();
    const [a, b] = mc.services;
    await handleInboundEmail({ from: a.email!, to: [mc.inboxAddress], subject: "Re", text: "Hello from A", messageId: "<sa-" + mc.shortId + ">", inReplyTo: null, providerId: null, attachments: [] });
    const relay = dryRunOutbox.filter((x) => x.to === email && x.subject.startsWith("Advice A replied")).pop();
    assert.equal(relay?.replyTo, serviceReplyAddress(mc.shortId, a.id));
    const out = await handleInboundEmail({ from: email, to: [serviceReplyAddress(mc.shortId, b.id)], subject: "Re: Advice A replied", text: "Please ask B about Tuesday", messageId: "<cr1-" + mc.shortId + ">", inReplyTo: null, providerId: null, attachments: [] });
    assert.equal(out.result, "client_reply_queued");
    const fwd = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, direction: "out", kind: "reply_to_service" } });
    assert.equal(fwd?.caseServiceId, b.id);
    assert.equal(fwd?.approvalStatus, "pending");
  });

  it("plain case address with several services: stores, does not forward, asks the client; picking routes it once", async () => {
    const { handleInboundEmail, routeClientReply } = await import("@/lib/case-manager/inbound");
    const mc = await twoServiceCase();
    const out = await handleInboundEmail({ from: email, to: [mc.inboxAddress], subject: "Re", text: "Yes please", messageId: "<cr2-" + mc.shortId + ">", inReplyTo: null, providerId: null, attachments: [] });
    assert.equal(out.result, "client_reply_needs_service");
    const stored = await db.caseMessage.findUnique({ where: { id: out.messageId! } });
    assert.equal(stored?.status, "unmatched");
    assert.equal(await db.caseMessage.count({ where: { managedCaseId: mc.id, direction: "out" } }), 0);
    const ask = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, direction: "to_client", subject: "Which service is your reply for?" } });
    assert.ok(ask && ask.body.includes("/api/case-manager/link?t="));
    assert.equal(await routeClientReply(mc.id, stored!.id, mc.services[1].id, db, userId), "routed");
    assert.equal(await routeClientReply(mc.id, stored!.id, mc.services[0].id, db, userId), "not_found");
    const fwd = await db.caseMessage.findMany({ where: { managedCaseId: mc.id, direction: "out", kind: "reply_to_service" } });
    assert.equal(fwd.length, 1);
    assert.equal(fwd[0].caseServiceId, mc.services[1].id);
  });

  it("plain case address threaded to a relay goes to that relay's service", async () => {
    const { handleInboundEmail } = await import("@/lib/case-manager/inbound");
    const mc = await twoServiceCase();
    const b = mc.services[1];
    await handleInboundEmail({ from: b.email!, to: [mc.inboxAddress], subject: "Re", text: "Hello from B", messageId: "<sb-" + mc.shortId + ">", inReplyTo: null, providerId: null, attachments: [] });
    const relay = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, kind: "relay" } });
    assert.ok(relay?.messageId);
    const out = await handleInboundEmail({ from: email, to: [mc.inboxAddress], subject: "Re", text: "Thanks B", messageId: "<cr3-" + mc.shortId + ">", inReplyTo: relay!.messageId, providerId: null, attachments: [] });
    assert.equal(out.result, "client_reply_queued");
    const fwd = await db.caseMessage.findFirst({ where: { managedCaseId: mc.id, direction: "out", kind: "reply_to_service" } });
    assert.equal(fwd?.caseServiceId, b.id);
  });
});

describe("website How to book reader (fixture HTML, no live fetches)", () => {
  const home = '<html><body><a href="/about">About</a><a href="/contact-us">Contact us</a><a href="https://other.example.com/book">Book elsewhere</a><a href="/book-an-appointment">Book an appointment</a></body></html>';
  const contact = '<html><body><p>Call us on 01424 123456 or email <a href="mailto:advice@example.org">us</a>.</p><p>Monday to Friday 9am to 5pm</p><p>Our advice is free.</p><p>We help residents of Hastings.</p><form><input name="email"><textarea name="message"></textarea></form></body></html>';
  const pages: Record<string, string> = {
    "https://lawcentre.example.org/robots.txt": "User-agent: *\nDisallow: /private\n",
    "https://lawcentre.example.org/": home,
    "https://lawcentre.example.org/contact-us": contact,
    "https://lawcentre.example.org/book-an-appointment": "<html><body><h1>Appointments</h1><a href='/booking-form'>Book online</a></body></html>",
  };
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const text = pages[url];
    return { ok: text !== undefined, status: text !== undefined ? 200 : 404, text: text || "", contentType: url.endsWith("robots.txt") ? "text/plain" : "text/html" };
  };

  it("finds same-site contact and booking links only", async () => {
    const { findCandidateLinks } = await import("@/lib/case-manager/site-reader");
    assert.deepEqual(findCandidateLinks(home, "https://lawcentre.example.org/"), ["https://lawcentre.example.org/book-an-appointment", "https://lawcentre.example.org/contact-us"]);
  });
  it("respects robots.txt rules", async () => {
    const { robotsAllows } = await import("@/lib/case-manager/site-reader");
    assert.equal(robotsAllows("User-agent: *\nDisallow: /private", "/private/x"), false);
    assert.equal(robotsAllows("User-agent: *\nDisallow: /", "/contact"), false);
    assert.equal(robotsAllows("User-agent: *\nDisallow: /\nAllow: /contact", "/contact"), true);
    assert.equal(robotsAllows("", "/anything"), true);
  });
  it("extracts booking details from fixtures", async () => {
    const { readServiceWebsite } = await import("@/lib/case-manager/site-reader");
    calls.length = 0;
    const info = await readServiceWebsite("lawcentre.example.org", fetcher, false);
    assert.ok(info);
    assert.equal(info!.phone, "01424 123456");
    assert.equal(info!.email, "advice@example.org");
    assert.equal(info!.bookingMethod, "online_form");
    assert.match(info!.hours || "", /Monday to Friday/);
    assert.match(info!.costsText || "", /free/);
    assert.match(info!.eligibility || "", /residents of Hastings/);
    assert.ok(info!.sourceUrls.includes("https://lawcentre.example.org/contact-us"));
    assert.ok(calls.includes("https://lawcentre.example.org/robots.txt"));
  });
  it("fails gracefully when the site can't be read or robots blocks it", async () => {
    const { readServiceWebsite } = await import("@/lib/case-manager/site-reader");
    assert.equal(await readServiceWebsite("https://down.example.org", fetcher, false), null);
    assert.equal(await readServiceWebsite("not a url http://", fetcher, false), null);
    const blocked = async (url: string) => ({ ok: true, status: 200, text: url.endsWith("robots.txt") ? "User-agent: *\nDisallow: /" : home, contentType: url.endsWith("robots.txt") ? "text/plain" : "text/html" });
    assert.equal(await readServiceWebsite("https://lawcentre.example.org/", blocked, false), null);
  });
  it("profiles are fresh for 30 days", async () => {
    const { profileIsFresh } = await import("@/lib/case-manager/site-reader");
    const now = new Date("2026-12-15T00:00:00Z");
    assert.equal(profileIsFresh(new Date("2026-12-01T00:00:00Z"), now), true);
    assert.equal(profileIsFresh(new Date("2026-11-01T00:00:00Z"), now), false);
    assert.equal(profileIsFresh(null, now), false);
  });
});

describe("visibility gate", () => {
  it("is hidden by default, public when CASE_MANAGER_PUBLIC=true, and open to preview emails", async () => {
    const { caseManagerVisibleFor } = await import("@/lib/case-manager/visibility");
    const pub = process.env.CASE_MANAGER_PUBLIC;
    const prev = process.env.CASE_MANAGER_PREVIEW_EMAILS;
    try {
      delete process.env.CASE_MANAGER_PUBLIC;
      process.env.CASE_MANAGER_PREVIEW_EMAILS = " Preview@Example.com , second@example.com";
      assert.equal(caseManagerVisibleFor(null), false);
      assert.equal(caseManagerVisibleFor("someone@example.com"), false);
      assert.equal(caseManagerVisibleFor("preview@example.com"), true);
      assert.equal(caseManagerVisibleFor("SECOND@example.com"), true);
      process.env.CASE_MANAGER_PREVIEW_EMAILS = "";
      assert.equal(caseManagerVisibleFor("preview@example.com"), false);
      process.env.CASE_MANAGER_PUBLIC = "true";
      assert.equal(caseManagerVisibleFor(null), true);
    } finally {
      if (pub === undefined) delete process.env.CASE_MANAGER_PUBLIC; else process.env.CASE_MANAGER_PUBLIC = pub;
      if (prev === undefined) delete process.env.CASE_MANAGER_PREVIEW_EMAILS; else process.env.CASE_MANAGER_PREVIEW_EMAILS = prev;
    }
  });
});
