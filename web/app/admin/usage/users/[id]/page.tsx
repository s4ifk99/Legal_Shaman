import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isAdminEmail } from "@/lib/admin/admin-users";
import { accountsPrisma } from "@/lib/db/accounts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminUserChatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ chat?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || !isAdminEmail(me.email)) notFound();
  const { id } = await params;
  const { chat: chatId } = await searchParams;
  const user = await accountsPrisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, createdAt: true, autoDeleteWeekly: true, privacyConsentAt: true },
  });
  if (!user) notFound();
  const chats = await accountsPrisma.chat.findMany({
    where: { userId: id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, area: true, messageCount: true, updatedAt: true },
  });
  const openId = chatId || chats[0]?.id;
  const open = openId
    ? await accountsPrisma.chat.findFirst({
        where: { id: openId, userId: id },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      })
    : null;

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-6 text-sm">
      <Link href="/admin/usage" className="underline">← Usage</Link>
      <h1 className="text-xl font-bold">{user.email}</h1>
      <p className="text-foreground/70">
        {user.name} · joined {user.createdAt.toISOString().slice(0, 10)} · auto-delete {user.autoDeleteWeekly ? "on" : "off"} · consent{" "}
        {user.privacyConsentAt ? user.privacyConsentAt.toISOString().slice(0, 10) : "not yet"}
      </p>
      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <ul className="space-y-1">
          {chats.map((c) => (
            <li key={c.id}>
              <Link
                href={"/admin/usage/users/" + id + "?chat=" + c.id}
                className={"block rounded border px-2 py-1 " + (c.id === openId ? "border-primary bg-primary/10" : "")}
              >
                <span className="block truncate font-medium">{c.title}</span>
                <span className="text-xs text-foreground/60">{(c.area || "unclassified") + " · " + c.messageCount + " msgs · " + c.updatedAt.toISOString().slice(0, 10)}</span>
              </Link>
            </li>
          ))}
          {chats.length === 0 ? <li className="text-foreground/60">No chats.</li> : null}
        </ul>
        <section className="space-y-2">
          {open ? (
            <>
              {open.summary ? (
                <details className="rounded border p-2">
                  <summary className="cursor-pointer font-semibold">Case summary and routing</summary>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs">{JSON.stringify({ summary: open.summary, routing: open.routing }, null, 2)}</pre>
                </details>
              ) : null}
              {open.messages.map((m) => (
                <div key={m.id} className={"rounded-lg border p-2 " + (m.role === "user" ? "bg-muted/50" : "")}>
                  <div className="text-xs text-foreground/60">{m.role + " · " + m.createdAt.toISOString().replace("T", " ").slice(0, 19) + " UTC"}</div>
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>
              ))}
            </>
          ) : (
            <p className="text-foreground/60">Select a chat.</p>
          )}
        </section>
      </div>
    </main>
  );
}
