import type { ChatDb } from "@/lib/chats/store";

export type UsageStats = {
  totals: { accounts: number; chats: number; messages: number; autoDeleteUsers: number; openDeletionRequests: number };
  active: { d1: number; d7: number; d30: number };
  signupsByDay: { day: string; count: number }[];
  signupsByWeek: { week: string; count: number }[];
  chatsByDay: { day: string; chats: number; messages: number }[];
  topAreas: { area: string; count: number }[];
};

type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const d = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export async function usageStats(db: ChatDb, days = 30): Promise<UsageStats> {
  const since = new Date(Date.now() - days * 86_400_000);
  const [accounts, chats, messages, autoDeleteUsers, openDeletionRequests] = await Promise.all([
    db.user.count(),
    db.chat.count(),
    db.chatMessage.count(),
    db.user.count({ where: { autoDeleteWeekly: true } }),
    db.dataDeletionRequest.count({ where: { status: "open" } }),
  ]);
  const activeSince = async (ms: number) => {
    const rows = await db.chatMessage.groupBy({
      by: ["userId"],
      where: { createdAt: { gte: new Date(Date.now() - ms) }, role: "user" },
    });
    return rows.length;
  };
  const [d1, d7, d30] = await Promise.all([activeSince(86_400_000), activeSince(7 * 86_400_000), activeSince(30 * 86_400_000)]);

  const signupsByDay = (await db.$queryRaw<Row[]>`SELECT date_trunc('day', created_at AT TIME ZONE 'Europe/London') AS day, count(*)::int AS count
      FROM users WHERE created_at >= ${since} GROUP BY 1 ORDER BY 1 DESC`).map((r) => ({ day: d(r.day), count: n(r.count) }));
  const signupsByWeek = (await db.$queryRaw<Row[]>`SELECT date_trunc('week', created_at AT TIME ZONE 'Europe/London') AS week, count(*)::int AS count
      FROM users GROUP BY 1 ORDER BY 1 DESC LIMIT 12`).map((r) => ({ week: d(r.week), count: n(r.count) }));
  const chatDays = await db.$queryRaw<Row[]>`SELECT date_trunc('day', created_at AT TIME ZONE 'Europe/London') AS day,
             count(DISTINCT chat_id)::int AS chats, count(*)::int AS messages
      FROM chat_messages WHERE created_at >= ${since} GROUP BY 1 ORDER BY 1 DESC`;
  const chatsByDay = chatDays.map((r) => ({ day: d(r.day), chats: n(r.chats), messages: n(r.messages) }));
  const areas = await db.chat.groupBy({ by: ["area"], _count: { _all: true }, orderBy: { _count: { area: "desc" } }, take: 10 });
  const topAreas = areas.map((a) => ({ area: a.area || "unclassified", count: a._count._all }));

  return {
    totals: { accounts, chats, messages, autoDeleteUsers, openDeletionRequests },
    active: { d1, d7, d30 },
    signupsByDay,
    signupsByWeek,
    chatsByDay,
    topAreas,
  };
}

export async function searchUsers(db: ChatDb, q: string, take = 50) {
  const query = q.trim();
  return db.user.findMany({
    where: query
      ? { OR: [{ email: { contains: query, mode: "insensitive" } }, { name: { contains: query, mode: "insensitive" } }] }
      : undefined,
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      lastActiveAt: true,
      autoDeleteWeekly: true,
      privacyConsentAt: true,
      _count: { select: { chats: true, chatMessages: true } },
    },
  });
}
