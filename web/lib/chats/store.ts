import type { Prisma, PrismaClient } from "@prisma/client";

/** All chat persistence goes through here; every function takes the accounts client so tests can pass a throwaway DB. */
export type ChatDb = PrismaClient;

const MAX_STATE_BYTES = 750_000;
const MAX_MESSAGE_CHARS = 20_000;

function asJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return v as Prisma.InputJsonValue;
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

export function chatTitleFrom(headline: unknown, firstMessage: string): string {
  const h = typeof headline === "string" ? headline.trim() : "";
  if (h) return clip(h, 200);
  const m = firstMessage.trim().replace(/\s+/g, " ");
  if (!m) return "Your situation";
  return m.length > 80 ? m.slice(0, 77) + "..." : m;
}

/** Find the user's chat by id, or create a new one. Never returns another user's chat. */
export async function getOrCreateChat(
  db: ChatDb,
  userId: string,
  chatId: string | null | undefined,
  opts: { firstMessage?: string; caseId?: string | null } = {},
) {
  if (chatId) {
    const existing = await db.chat.findFirst({ where: { id: chatId, userId } });
    if (existing) return existing;
  }
  return db.chat.create({
    data: {
      userId,
      caseId: opts.caseId || null,
      title: chatTitleFrom(null, opts.firstMessage || ""),
    },
  });
}

export type TurnRecord = {
  userMessage: string;
  reply: string;
  meta?: Record<string, unknown>;
  area?: string | null;
  summary?: unknown;
  routing?: unknown;
  facts?: unknown;
  headline?: string | null;
  caseId?: string | null;
};

/** Persist one advisor turn (user message + assistant reply) and update the chat's derived fields. */
export async function recordTurn(db: ChatDb, userId: string, chatId: string, turn: TurnRecord) {
  const now = new Date();
  const later = new Date(now.getTime() + 1);
  await db.$transaction([
    db.chatMessage.create({
      data: { chatId, userId, role: "user", content: clip(turn.userMessage, MAX_MESSAGE_CHARS), createdAt: now },
    }),
    db.chatMessage.create({
      data: {
        chatId,
        userId,
        role: "assistant",
        content: clip(turn.reply || "", MAX_MESSAGE_CHARS),
        meta: asJson(turn.meta),
        createdAt: later,
      },
    }),
    db.chat.update({
      where: { id: chatId },
      data: {
        messageCount: { increment: 2 },
        lastMessageAt: later,
        ...(turn.area ? { area: clip(turn.area, 128) } : {}),
        ...(turn.summary ? { summary: asJson(turn.summary) } : {}),
        ...(turn.routing ? { routing: asJson(turn.routing) } : {}),
        ...(turn.facts ? { facts: asJson(turn.facts) } : {}),
        ...(turn.headline ? { title: chatTitleFrom(turn.headline, "") } : {}),
        ...(turn.caseId ? { caseId: clip(turn.caseId, 128) } : {}),
      },
    }),
    db.user.update({ where: { id: userId }, data: { lastActiveAt: later } }),
  ]);
}

/** Save the client flow snapshot used to resume across devices. Returns false when not the owner or too big. */
export async function saveChatState(db: ChatDb, userId: string, chatId: string, state: unknown, caseId?: string | null) {
  const size = JSON.stringify(state ?? null).length;
  if (size > MAX_STATE_BYTES) return false;
  const res = await db.chat.updateMany({
    where: { id: chatId, userId },
    data: { state: asJson(state), ...(caseId ? { caseId: clip(caseId, 128) } : {}) },
  });
  return res.count > 0;
}

type ImportMessage = { role?: string; text?: string };

/** Import a signed-out visitor's local chat into a new server chat after they sign in. */
export async function importLocalChat(db: ChatDb, userId: string, state: unknown, caseId?: string | null) {
  const s = (state || {}) as { messages?: ImportMessage[]; title?: string };
  const msgs = (Array.isArray(s.messages) ? s.messages : [])
    .filter((m) => (m.role === "you" || m.role === "shaman") && typeof m.text === "string" && m.text.trim())
    .slice(-200);
  const firstUser = msgs.find((m) => m.role === "you")?.text || "";
  const chat = await db.chat.create({
    data: {
      userId,
      caseId: caseId || null,
      title: chatTitleFrom(null, firstUser),
      state: JSON.stringify(state ?? null).length <= MAX_STATE_BYTES ? asJson(state) : undefined,
      messageCount: msgs.length,
      lastMessageAt: msgs.length ? new Date() : null,
    },
  });
  if (msgs.length) {
    const base = Date.now() - msgs.length;
    await db.chatMessage.createMany({
      data: msgs.map((m, i) => ({
        chatId: chat.id,
        userId,
        role: m.role === "you" ? "user" : "assistant",
        content: clip(String(m.text), MAX_MESSAGE_CHARS),
        meta: { imported: true } as Prisma.InputJsonValue,
        createdAt: new Date(base + i),
      })),
    });
  }
  return chat;
}

export async function listChats(db: ChatDb, userId: string) {
  return db.chat.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, area: true, messageCount: true, createdAt: true, updatedAt: true, lastMessageAt: true },
  });
}

export async function getChatWithMessages(db: ChatDb, userId: string, chatId: string) {
  return db.chat.findFirst({
    where: { id: chatId, userId },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
}

export async function latestChat(db: ChatDb, userId: string) {
  return db.chat.findFirst({ where: { userId }, orderBy: { updatedAt: "desc" } });
}

/** Hard-delete case rows created from these chats (they hold a copy of recent messages). */
async function deleteLinkedCases(db: ChatDb, userId: string, caseIds: string[]) {
  const ids = caseIds.filter(Boolean);
  if (!ids.length) return 0;
  try {
    const r = await db.consumerCase.deleteMany({ where: { userId, id: { in: ids } } });
    return r.count;
  } catch {
    return 0; // cases table may not exist yet on an un-migrated DB
  }
}

/** Hard delete one chat (messages cascade) plus its linked case. */
export async function deleteChat(db: ChatDb, userId: string, chatId: string) {
  const chat = await db.chat.findFirst({ where: { id: chatId, userId }, select: { id: true, caseId: true } });
  if (!chat) return false;
  await db.chat.delete({ where: { id: chat.id } });
  await deleteLinkedCases(db, userId, chat.caseId ? [chat.caseId] : []);
  return true;
}

/** Hard delete all of a user's chats, messages and saved cases. The account itself stays. */
export async function deleteAllHistory(db: ChatDb, userId: string) {
  const chats = await db.chat.deleteMany({ where: { userId } });
  await db.chatMessage.deleteMany({ where: { userId } });
  let cases = 0;
  try {
    cases = (await db.consumerCase.deleteMany({ where: { userId } })).count;
  } catch {
    cases = 0;
  }
  return { chats: chats.count, cases };
}

/** Hard delete the account. Chats, messages, cases, bookmarks, tokens cascade via FKs. */
export async function deleteAccount(db: ChatDb, userId: string) {
  await deleteAllHistory(db, userId);
  await db.user.delete({ where: { id: userId } });
}

export async function setAutoDeleteWeekly(db: ChatDb, userId: string, on: boolean) {
  const u = await db.user.update({ where: { id: userId }, data: { autoDeleteWeekly: on }, select: { autoDeleteWeekly: true } });
  return u.autoDeleteWeekly;
}

export async function recordPrivacyConsent(db: ChatDb, userId: string, version: string) {
  await db.user.update({ where: { id: userId }, data: { privacyConsentAt: new Date(), privacyConsentVersion: version } });
}

export async function createDeletionRequest(
  db: ChatDb,
  input: { userId: string | null; email: string; details?: string | null },
) {
  return db.dataDeletionRequest.create({
    data: { userId: input.userId, email: clip(input.email, 255), details: input.details ? clip(input.details, 4000) : null },
  });
}

/** Weekly purge: hard-delete history ONLY for users who ticked auto-delete. */
export async function purgeWeeklyOptedIn(db: ChatDb) {
  const users = await db.user.findMany({ where: { autoDeleteWeekly: true }, select: { id: true } });
  let chats = 0;
  let cases = 0;
  for (const u of users) {
    const r = await deleteAllHistory(db, u.id);
    chats += r.chats;
    cases += r.cases;
  }
  return { users: users.length, chats, cases };
}
