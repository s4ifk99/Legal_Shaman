/**
 * Messages API auth + ownership isolation.
 * Run: npm run test:messages
 */
import { afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

type ListGet = (req: Request) => Promise<Response>;
type ThreadGet = (req: Request, ctx: { params: Promise<{ threadId: string }> }) => Promise<Response>;

const state = {
  user: null as null | { id: string; email: string; name: string; emailVerified: boolean; plan: string; privacyConsented: boolean },
  threadsFor: [] as string[],
  threadLookups: [] as { userId: string; threadId: string }[],
  /** Thread is only returned when the requesting userId matches ownerUserId. */
  ownedThread: null as null | { id: string; managedCaseId: string; ownerUserId: string },
};

let listGet: ListGet | null = null;
let threadGet: ThreadGet | null = null;

before(async () => {
  mock.module("@/lib/auth/get-current-user", {
    namedExports: {
      getCurrentUser: async () => state.user,
    },
  });

  mock.module("@/lib/messages/load-inbox", {
    namedExports: {
      parseInboxFilter: (raw: string | null) => (raw === "replied" || raw === "awaiting" ? raw : "all"),
      listInboxThreadsForUser: async (userId: string) => {
        state.threadsFor.push(userId);
        return [
          {
            id: "svc:owned",
            managedCaseId: "case-owned",
            caseShortId: "aa11",
            caseTitle: "Owned case",
            caseServiceId: "owned",
            counterpartName: "Firm A",
            counterpartEmail: "a@example.com",
            subject: "Hello",
            preview: "Preview",
            status: "sent",
            statusLabel: "Sent",
            lastAt: "2026-12-20T10:00:00.000Z",
            messageCount: 1,
          },
        ];
      },
      getInboxThreadForUser: async (userId: string, threadId: string) => {
        state.threadLookups.push({ userId, threadId });
        const owned = state.ownedThread;
        if (!owned || owned.id !== threadId || owned.ownerUserId !== userId) return null;
        return {
          id: owned.id,
          managedCaseId: owned.managedCaseId,
          caseShortId: "aa11",
          caseTitle: "Owned case",
          caseServiceId: "owned",
          counterpartName: "Firm A",
          counterpartEmail: "a@example.com",
          subject: "Hello",
          preview: "Preview",
          status: "sent" as const,
          statusLabel: "Sent",
          lastAt: "2026-12-20T10:00:00.000Z",
          messageCount: 1,
          caseHref: "/case-manager/case-owned",
          messages: [],
        };
      },
    },
  });

  listGet = (await import("@/app/api/messages/route")).GET;
  threadGet = (await import("@/app/api/messages/[threadId]/route")).GET;
});

afterEach(() => {
  state.user = null;
  state.threadsFor = [];
  state.threadLookups = [];
  state.ownedThread = null;
});

describe("GET /api/messages", () => {
  it("returns 401 when signed out", async () => {
    assert.ok(listGet);
    const res = await listGet!(new Request("http://localhost/api/messages"));
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: "auth_required" });
    assert.equal(state.threadsFor.length, 0);
  });

  it("lists only the signed-in user's threads", async () => {
    state.user = {
      id: "user-a",
      email: "a@example.com",
      name: "A",
      emailVerified: true,
      plan: "free",
      privacyConsented: true,
    };
    const res = await listGet!(new Request("http://localhost/api/messages?filter=all"));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(state.threadsFor[0], "user-a");
    assert.equal(body.threads[0].id, "svc:owned");
  });
});

describe("GET /api/messages/[threadId]", () => {
  it("returns 401 when signed out", async () => {
    assert.ok(threadGet);
    const res = await threadGet!(new Request("http://localhost/api/messages/svc:owned"), {
      params: Promise.resolve({ threadId: "svc:owned" }),
    });
    assert.equal(res.status, 401);
    assert.equal(state.threadLookups.length, 0);
  });

  it("returns 404 when user B requests user A's thread", async () => {
    state.user = {
      id: "user-b",
      email: "b@example.com",
      name: "B",
      emailVerified: true,
      plan: "free",
      privacyConsented: true,
    };
    state.ownedThread = { id: "svc:owned", managedCaseId: "case-owned", ownerUserId: "user-a" };
    const res = await threadGet!(new Request("http://localhost/api/messages/svc:owned"), {
      params: Promise.resolve({ threadId: "svc:owned" }),
    });
    assert.equal(state.threadLookups[0]?.userId, "user-b");
    assert.equal(res.status, 404);
  });

  it("returns the thread when the signed-in user owns it", async () => {
    state.user = {
      id: "user-a",
      email: "a@example.com",
      name: "A",
      emailVerified: true,
      plan: "free",
      privacyConsented: true,
    };
    state.ownedThread = { id: "svc:owned", managedCaseId: "case-owned", ownerUserId: "user-a" };
    const res = await threadGet!(new Request("http://localhost/api/messages/svc:owned"), {
      params: Promise.resolve({ threadId: "svc:owned" }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.thread.id, "svc:owned");
    assert.equal(state.threadLookups[0]?.userId, "user-a");
  });
});
