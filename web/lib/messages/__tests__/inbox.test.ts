/**
 * Messages inbox: thread grouping, status mapping, filters, sorting.
 * Run: npm run test:messages
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildInboxThreadDetail,
  buildInboxThreads,
  mapThreadStatus,
  matchesInboxFilter,
  parseThreadId,
  threadIdFor,
  type InboxCaseInput,
  type InboxMessageInput,
} from "@/lib/messages/inbox";

function msg(partial: Partial<InboxMessageInput> & Pick<InboxMessageInput, "id" | "direction" | "status">): InboxMessageInput {
  return {
    managedCaseId: "case-a",
    caseServiceId: "svc-1",
    kind: "enquiry",
    fromAddress: null,
    toAddress: "lawyer@example.com",
    subject: "Enquiry about your matter",
    body: "Hello, we are writing on behalf of our client.",
    aiSummary: null,
    sentAt: null,
    createdAt: "2026-12-20T10:00:00.000Z",
    ...partial,
  };
}

const baseCase: InboxCaseInput = {
  id: "case-a",
  shortId: "ab12",
  title: "Housing deposit",
  services: [{ id: "svc-1", name: "Smith & Co Solicitors", email: "lawyer@example.com", status: "sent" }],
  messages: [],
};

describe("thread ids", () => {
  it("builds and parses service and case thread ids", () => {
    assert.equal(threadIdFor("c1", "s1"), "svc:s1");
    assert.equal(threadIdFor("c1", null), "case:c1");
    assert.deepEqual(parseThreadId("svc:abc"), { kind: "svc", id: "abc" });
    assert.deepEqual(parseThreadId("case:xyz"), { kind: "case", id: "xyz" });
    assert.equal(parseThreadId("nope"), null);
  });
});

describe("mapThreadStatus", () => {
  it("maps failed, pending, replied, and sent from stored state", () => {
    assert.equal(
      mapThreadStatus({ messages: [{ direction: "out", status: "failed" }] }),
      "failed",
    );
    assert.equal(
      mapThreadStatus({ messages: [{ direction: "out", status: "blocked" }] }),
      "failed",
    );
    assert.equal(
      mapThreadStatus({ messages: [{ direction: "out", status: "held" }] }),
      "pending",
    );
    assert.equal(
      mapThreadStatus({
        messages: [
          { direction: "out", status: "sent" },
          { direction: "in", status: "received" },
        ],
      }),
      "replied",
    );
    assert.equal(
      mapThreadStatus({
        messages: [{ direction: "out", status: "sent" }],
        serviceStatus: "replied",
      }),
      "replied",
    );
    assert.equal(
      mapThreadStatus({ messages: [{ direction: "out", status: "sent" }] }),
      "sent",
    );
  });
});

describe("matchesInboxFilter", () => {
  it("filters replied vs awaiting", () => {
    assert.equal(matchesInboxFilter("replied", "replied"), true);
    assert.equal(matchesInboxFilter("sent", "replied"), false);
    assert.equal(matchesInboxFilter("sent", "awaiting"), true);
    assert.equal(matchesInboxFilter("pending", "awaiting"), true);
    assert.equal(matchesInboxFilter("replied", "awaiting"), false);
    assert.equal(matchesInboxFilter("failed", "all"), true);
  });
});

describe("buildInboxThreads", () => {
  it("groups by service, sorts newest first, and applies filters", () => {
    const cases: InboxCaseInput[] = [
      {
        ...baseCase,
        services: [
          { id: "svc-1", name: "Smith & Co Solicitors", email: "lawyer@example.com", status: "sent" },
          { id: "svc-2", name: "Citizens Advice", email: "advice@example.org", status: "replied" },
        ],
        messages: [
          msg({
            id: "m1",
            caseServiceId: "svc-1",
            direction: "out",
            status: "sent",
            sentAt: "2026-12-20T10:00:00.000Z",
            createdAt: "2026-12-20T10:00:00.000Z",
            body: "First enquiry to Smith",
          }),
          msg({
            id: "m2",
            caseServiceId: "svc-2",
            direction: "out",
            status: "sent",
            toAddress: "advice@example.org",
            subject: "Advice request",
            sentAt: "2026-12-21T09:00:00.000Z",
            createdAt: "2026-12-21T09:00:00.000Z",
            body: "Enquiry to CAB",
          }),
          msg({
            id: "m3",
            caseServiceId: "svc-2",
            direction: "in",
            status: "received",
            fromAddress: "advice@example.org",
            toAddress: null,
            subject: "Re: Advice request",
            sentAt: null,
            createdAt: "2026-12-22T11:00:00.000Z",
            body: "We can help you next Tuesday.",
            aiSummary: "CAB offered an appointment next Tuesday.",
          }),
        ],
      },
    ];

    const all = buildInboxThreads(cases, "all");
    assert.equal(all.length, 2);
    assert.equal(all[0]!.counterpartName, "Citizens Advice");
    assert.equal(all[0]!.status, "replied");
    assert.equal(all[0]!.statusLabel, "Replied");
    assert.match(all[0]!.preview, /appointment/i);
    assert.equal(all[1]!.counterpartName, "Smith & Co Solicitors");
    assert.equal(all[1]!.status, "sent");
    assert.equal(all[1]!.statusLabel, "Sent");

    const replied = buildInboxThreads(cases, "replied");
    assert.equal(replied.length, 1);
    assert.equal(replied[0]!.id, "svc:svc-2");

    const awaiting = buildInboxThreads(cases, "awaiting");
    assert.equal(awaiting.length, 1);
    assert.equal(awaiting[0]!.id, "svc:svc-1");
  });

  it("hides cancelled drafts and keeps pending held emails", () => {
    const cases: InboxCaseInput[] = [
      {
        ...baseCase,
        messages: [
          msg({ id: "cancelled", direction: "out", status: "cancelled" }),
          msg({
            id: "held",
            direction: "out",
            status: "held",
            createdAt: "2026-12-23T08:00:00.000Z",
            body: "Held first contact",
          }),
        ],
      },
    ];
    const threads = buildInboxThreads(cases, "all");
    assert.equal(threads.length, 1);
    assert.equal(threads[0]!.status, "pending");
    assert.equal(threads[0]!.messageCount, 1);
  });
});

describe("buildInboxThreadDetail", () => {
  it("returns chronological messages for a service thread", () => {
    const cases: InboxCaseInput[] = [
      {
        ...baseCase,
        messages: [
          msg({
            id: "m1",
            direction: "out",
            status: "sent",
            createdAt: "2026-12-20T10:00:00.000Z",
            sentAt: "2026-12-20T10:00:00.000Z",
          }),
          msg({
            id: "m2",
            direction: "in",
            status: "received",
            fromAddress: "lawyer@example.com",
            toAddress: null,
            subject: "Re: Enquiry",
            createdAt: "2026-12-21T12:00:00.000Z",
            body: "Thanks, we will call you.",
          }),
        ],
      },
    ];
    const detail = buildInboxThreadDetail(cases, "svc:svc-1");
    assert.ok(detail);
    assert.equal(detail!.messages.length, 2);
    assert.equal(detail!.messages[0]!.role, "outbound");
    assert.equal(detail!.messages[1]!.role, "inbound");
    assert.equal(detail!.caseHref, "/case-manager/case-a");
    assert.equal(detail!.counterpartEmail, "lawyer@example.com");
  });

  it("returns null for unknown thread ids", () => {
    assert.equal(buildInboxThreadDetail([baseCase], "svc:missing"), null);
    assert.equal(buildInboxThreadDetail([baseCase], "bad"), null);
  });
});
