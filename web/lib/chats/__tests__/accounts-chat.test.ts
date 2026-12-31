/**
 * Accounts + chat tracking tests.
 * Route/auth/admin tests run anywhere. DB tests need a THROWAWAY Postgres with all migrations applied:
 *   TEST_ACCOUNTS_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/ls_test npm run test:accounts
 * Never point TEST_ACCOUNTS_DATABASE_URL at production.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.USER_SESSION_SECRET = process.env.USER_SESSION_SECRET || "test-session-secret";
const TEST_DB = process.env.TEST_ACCOUNTS_DATABASE_URL?.trim();
if (TEST_DB) {
  if (/neon\.tech|amazonaws/i.test(TEST_DB)) throw new Error("Refusing to run DB tests against a hosted DB");
  // Routes that use accountsPrisma must hit the throwaway DB, never prod.
  process.env.ACCOUNTS_DATABASE_URL = TEST_DB;
  process.env.DATABASE_URL = TEST_DB;
  delete process.env.ACCOUNTS_WS_PROXY;
}

import { createUserSessionToken } from "@/lib/auth/user-session";
import { isAdminEmail } from "@/lib/admin/admin-users";
import { requireUsageAdmin } from "@/lib/admin/usage-gate";
import { RegisterSchema } from "@/lib/bookmarks/schemas";

const post = (url: string, body: unknown, cookie?: string) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

describe("account required before the first message", () => {
  it("turn API returns 401 without a session", async () => {
    const { POST } = await import("@/app/api/cases/turn/route");
    const res = await POST(post("http://localhost/api/cases/turn", { userMessage: "my landlord kept my deposit" }));
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, "auth_required");
  });

  it("turn API returns 401 with a forged session cookie", async () => {
    const { POST } = await import("@/app/api/cases/turn/route");
    const res = await POST(post("http://localhost/api/cases/turn", { userMessage: "hi" }, "user_session=someone.deadbeef"));
    assert.equal(res.status, 401);
  });

  it("chat and account APIs return 401 without a session", async () => {
    const chats = await import("@/app/api/chats/route");
    assert.equal((await chats.GET(new Request("http://localhost/api/chats"))).status, 401);
    const hist = await import("@/app/api/account/history/route");
    assert.equal((await hist.DELETE(new Request("http://localhost/api/account/history", { method: "DELETE" }))).status, 401);
    const settings = await import("@/app/api/account/settings/route");
    assert.equal((await settings.GET(new Request("http://localhost/api/account/settings"))).status, 401);
  });

  it("sign-up requires ticking the privacy box", () => {
    const base = { email: "a@example.com", password: "password123!", confirmPassword: "password123!" };
    assert.equal(RegisterSchema.safeParse(base).success, false);
    assert.equal(RegisterSchema.safeParse({ ...base, acceptPrivacy: false }).success, false);
    assert.equal(RegisterSchema.safeParse({ ...base, acceptPrivacy: true }).success, true);
  });
});

describe("admin usage view", () => {
  it("allowlist matches case-insensitively and rejects others", () => {
    const env = { ADMIN_EMAILS: "Saif@Example.com, ops@example.com" };
    assert.equal(isAdminEmail("saif@example.com", env), true);
    assert.equal(isAdminEmail("someone@example.com", env), false);
    assert.equal(isAdminEmail("saif@example.com", {}), false);
  });

  it("is 401 signed out, 403 for non-admins, allowed for admins", async () => {
    process.env.ADMIN_EMAILS = "saif@example.com";
    delete process.env.ADMIN_SECRET;
    const req = new Request("http://localhost/api/admin/usage");
    const mk = (email: string) => async () => ({ id: "u1", email, name: "x", privacyConsentAt: new Date(), autoDeleteWeekly: false });
    const signedOut = await requireUsageAdmin(req, async () => null);
    assert.ok("response" in signedOut && signedOut.response.status === 401);
    const nonAdmin = await requireUsageAdmin(req, mk("user@example.com"));
    assert.ok("response" in nonAdmin && nonAdmin.response.status === 403);
    const admin = await requireUsageAdmin(req, mk("saif@example.com"));
    assert.ok("ok" in admin && admin.ok === true && admin.user?.email === "saif@example.com");
    const route = await import("@/app/api/admin/usage/route");
    assert.equal((await route.GET(req)).status, 401);
  });

  it("allows x-admin-secret when ADMIN_SECRET matches, rejects when unset or wrong", async () => {
    process.env.ADMIN_EMAILS = "saif@example.com";
    const noUser = async () => null;

    delete process.env.ADMIN_SECRET;
    const withHeaderNoSecret = new Request("http://localhost/api/admin/usage", {
      headers: { "x-admin-secret": "anything" },
    });
    const closed = await requireUsageAdmin(withHeaderNoSecret, noUser);
    assert.ok("response" in closed && closed.response.status === 401);

    process.env.ADMIN_SECRET = "usage-eval-secret";
    const wrong = await requireUsageAdmin(
      new Request("http://localhost/api/admin/usage", { headers: { "x-admin-secret": "wrong" } }),
      noUser,
    );
    assert.ok("response" in wrong && wrong.response.status === 401);

    const ok = await requireUsageAdmin(
      new Request("http://localhost/api/admin/usage", { headers: { "x-admin-secret": "usage-eval-secret" } }),
      noUser,
    );
    assert.ok("ok" in ok && ok.ok === true && ok.user === undefined);

    delete process.env.ADMIN_SECRET;
  });
});

describe("chat storage (throwaway DB)", { skip: !TEST_DB && "set TEST_ACCOUNTS_DATABASE_URL to run" }, () => {
  let db: any;
  let store: any;
  const ids: string[] = [];
  const mkUser = async (email: string, extra: Record<string, unknown> = {}) => {
    const u = await db.user.create({ data: { name: "T", email, privacyConsentAt: new Date(), ...extra } });
    ids.push(u.id);
    return u;
  };

  before(async () => {
    const { createPrismaClient } = await import("@/lib/db/prisma");
    db = createPrismaClient({ connectionString: TEST_DB!, label: "test", quiet: true });
    store = await import("@/lib/chats/store");
    await db.$executeRawUnsafe("DELETE FROM users WHERE email LIKE '%@accounts-test.local'");
  });
  after(async () => {
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  });

  it("weekly auto-delete defaults to unticked", async () => {
    const u = await db.user.create({ data: { name: "D", email: "default@accounts-test.local" } });
    ids.push(u.id);
    assert.equal(u.autoDeleteWeekly, false);
  });

  it("saves every turn and resumes the chat (state + messages)", async () => {
    const u = await mkUser("resume@accounts-test.local");
    const chat = await store.getOrCreateChat(db, u.id, null, { firstMessage: "My sister is executor of dad's will" });
    await store.recordTurn(db, u.id, chat.id, {
      userMessage: "My sister is executor of dad's will",
      reply: "That sounds hard. Here's what usually needs to be established.",
      meta: { checklist: ["Get a copy of the will"] },
      area: "probate",
      summary: { headline: "Estranged sibling is executor" },
      routing: { needsSolicitor: true, needsFreeAdvice: true },
    });
    const same = await store.getOrCreateChat(db, u.id, chat.id, { firstMessage: "x" });
    assert.equal(same.id, chat.id);
    await store.recordTurn(db, u.id, chat.id, { userMessage: "Tunbridge Wells", reply: "Thanks." });
    assert.equal(await store.saveChatState(db, u.id, chat.id, { phase: "advocate", messages: [{ role: "you", text: "hi" }] }), true);

    const resumed = await store.getChatWithMessages(db, u.id, chat.id);
    assert.equal(resumed.messages.length, 4);
    assert.deepEqual(resumed.messages.map((m: { role: string }) => m.role), ["user", "assistant", "user", "assistant"]);
    assert.equal(resumed.area, "probate");
    assert.equal(resumed.messageCount, 4);
    assert.ok(resumed.state);
    const latest = await store.latestChat(db, u.id);
    assert.equal(latest.id, chat.id);

    // another user can't read, write or reuse it
    const other = await mkUser("other@accounts-test.local");
    assert.equal(await store.getChatWithMessages(db, other.id, chat.id), null);
    assert.equal(await store.saveChatState(db, other.id, chat.id, {}), false);
    const fresh = await store.getOrCreateChat(db, other.id, chat.id, { firstMessage: "hello" });
    assert.notEqual(fresh.id, chat.id);
  });

  it("imports a local chat started before sign-in", async () => {
    const u = await mkUser("import@accounts-test.local");
    const chat = await store.importLocalChat(db, u.id, {
      messages: [{ role: "shaman", text: "Welcome" }, { role: "you", text: "Deposit not returned" }, { role: "shaman", text: "Ok" }],
    });
    const full = await store.getChatWithMessages(db, u.id, chat.id);
    assert.equal(full.messages.length, 3);
    assert.equal(full.title, "Deposit not returned");
  });

  it("delete this chat hard-deletes its messages and linked case", async () => {
    const u = await mkUser("delone@accounts-test.local");
    const c = await db.consumerCase.create({ data: { id: "case_t_" + u.id, userId: u.id, title: "t" } });
    const a = await store.getOrCreateChat(db, u.id, null, { firstMessage: "a", caseId: c.id });
    const b = await store.getOrCreateChat(db, u.id, null, { firstMessage: "b" });
    await store.recordTurn(db, u.id, a.id, { userMessage: "a", reply: "a" });
    await store.recordTurn(db, u.id, b.id, { userMessage: "b", reply: "b" });
    assert.equal(await store.deleteChat(db, "someone-else", a.id), false);
    assert.equal(await store.deleteChat(db, u.id, a.id), true);
    assert.equal(await db.chat.count({ where: { id: a.id } }), 0);
    assert.equal(await db.chatMessage.count({ where: { chatId: a.id } }), 0);
    assert.equal(await db.consumerCase.count({ where: { id: c.id } }), 0);
    assert.equal(await db.chatMessage.count({ where: { chatId: b.id } }), 2);
  });

  it("delete all my history removes every chat, message and case but keeps the account", async () => {
    const u = await mkUser("delall@accounts-test.local");
    await db.consumerCase.create({ data: { id: "case_all_" + u.id, userId: u.id, title: "t" } });
    for (const m of ["x", "y"]) {
      const ch = await store.getOrCreateChat(db, u.id, null, { firstMessage: m });
      await store.recordTurn(db, u.id, ch.id, { userMessage: m, reply: m });
    }
    const r = await store.deleteAllHistory(db, u.id);
    assert.equal(r.chats, 2);
    assert.equal(await db.chatMessage.count({ where: { userId: u.id } }), 0);
    assert.equal(await db.consumerCase.count({ where: { userId: u.id } }), 0);
    assert.equal(await db.user.count({ where: { id: u.id } }), 1);
  });

  it("ask us to delete my data records a request", async () => {
    const u = await mkUser("req@accounts-test.local");
    const row = await store.createDeletionRequest(db, { userId: u.id, email: u.email, details: "please delete" });
    assert.equal(row.status, "open");
    assert.equal(await db.dataDeletionRequest.count({ where: { userId: u.id } }), 1);
  });

  it("delete my account removes the user and all chat content", async () => {
    const u = await mkUser("delacct@accounts-test.local");
    const ch = await store.getOrCreateChat(db, u.id, null, { firstMessage: "z" });
    await store.recordTurn(db, u.id, ch.id, { userMessage: "z", reply: "z" });
    const req = await store.createDeletionRequest(db, { userId: u.id, email: u.email });
    await store.deleteAccount(db, u.id);
    assert.equal(await db.user.count({ where: { id: u.id } }), 0);
    assert.equal(await db.chat.count({ where: { userId: u.id } }), 0);
    assert.equal(await db.chatMessage.count({ where: { userId: u.id } }), 0);
    const kept = await db.dataDeletionRequest.findUnique({ where: { id: req.id } });
    assert.equal(kept.userId, null); // request record kept for the audit trail, unlinked
    await db.dataDeletionRequest.delete({ where: { id: req.id } });
  });

  it("weekly purge only affects opted-in users", async () => {
    const optIn = await mkUser("optin@accounts-test.local", { autoDeleteWeekly: true });
    const keep = await mkUser("keep@accounts-test.local");
    for (const u of [optIn, keep]) {
      const ch = await store.getOrCreateChat(db, u.id, null, { firstMessage: "m" });
      await store.recordTurn(db, u.id, ch.id, { userMessage: "m", reply: "m" });
    }
    assert.equal(await store.setAutoDeleteWeekly(db, keep.id, false), false);
    const r = await store.purgeWeeklyOptedIn(db);
    assert.ok(r.users >= 1);
    assert.equal(await db.chat.count({ where: { userId: optIn.id } }), 0);
    assert.equal(await db.chat.count({ where: { userId: keep.id } }), 1);
    assert.equal(await db.chatMessage.count({ where: { userId: keep.id } }), 2);
    assert.equal(await db.user.count({ where: { id: optIn.id } }), 1);
  });

  it("usage stats aggregate without errors", async () => {
    const { usageStats, searchUsers } = await import("@/lib/chats/usage");
    const s = await usageStats(db);
    assert.ok(s.totals.accounts >= 1);
    assert.ok(Array.isArray(s.topAreas));
    const users = await searchUsers(db, "keep@accounts-test");
    assert.equal(users.length, 1);
  });
});
