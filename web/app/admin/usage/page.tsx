import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isAdminEmail } from "@/lib/admin/admin-users";
import { accountsPrisma } from "@/lib/db/accounts";
import { searchUsers, usageStats } from "@/lib/chats/usage";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const th = "border-b px-2 py-1 text-left font-semibold";
const td = "border-b px-2 py-1";

export default async function AdminUsagePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await getCurrentUser();
  if (!me || !isAdminEmail(me.email)) notFound();
  const { q = "" } = await searchParams;
  const [stats, users] = await Promise.all([usageStats(accountsPrisma), searchUsers(accountsPrisma, q)]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-sm">
      <h1 className="text-2xl font-bold">Accounts and usage</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Accounts", stats.totals.accounts],
          ["Active today", stats.active.d1],
          ["Active 7 days", stats.active.d7],
          ["Active 30 days", stats.active.d30],
          ["Chats", stats.totals.chats],
          ["Messages", stats.totals.messages],
          ["Weekly auto-delete on", stats.totals.autoDeleteUsers],
          ["Open deletion requests", stats.totals.openDeletionRequests],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border p-3">
            <div className="text-xs text-foreground/60">{label}</div>
            <div className="text-xl font-bold">{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <section>
          <h2 className="mb-1 font-semibold">Sign-ups per day (30 days)</h2>
          <table className="w-full"><thead><tr><th className={th}>Day</th><th className={th}>Sign-ups</th></tr></thead>
            <tbody>{stats.signupsByDay.map((r) => <tr key={r.day}><td className={td}>{r.day}</td><td className={td}>{r.count}</td></tr>)}</tbody></table>
          <h2 className="mb-1 mt-4 font-semibold">Sign-ups per week</h2>
          <table className="w-full"><thead><tr><th className={th}>Week of</th><th className={th}>Sign-ups</th></tr></thead>
            <tbody>{stats.signupsByWeek.map((r) => <tr key={r.week}><td className={td}>{r.week}</td><td className={td}>{r.count}</td></tr>)}</tbody></table>
        </section>
        <section>
          <h2 className="mb-1 font-semibold">Chats and messages per day</h2>
          <table className="w-full"><thead><tr><th className={th}>Day</th><th className={th}>Chats</th><th className={th}>Messages</th></tr></thead>
            <tbody>{stats.chatsByDay.map((r) => <tr key={r.day}><td className={td}>{r.day}</td><td className={td}>{r.chats}</td><td className={td}>{r.messages}</td></tr>)}</tbody></table>
        </section>
        <section>
          <h2 className="mb-1 font-semibold">Top legal areas</h2>
          <table className="w-full"><thead><tr><th className={th}>Area</th><th className={th}>Chats</th></tr></thead>
            <tbody>{stats.topAreas.map((r) => <tr key={r.area}><td className={td}>{r.area}</td><td className={td}>{r.count}</td></tr>)}</tbody></table>
        </section>
      </div>

      <section>
        <h2 className="mb-2 font-semibold">Users</h2>
        <form className="mb-2 flex gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Search email or name" className="w-72 rounded border px-2 py-1" />
          <button type="submit" className="rounded border px-3 py-1">Search</button>
        </form>
        <table className="w-full">
          <thead><tr><th className={th}>Email</th><th className={th}>Name</th><th className={th}>Joined</th><th className={th}>Last active</th><th className={th}>Chats</th><th className={th}>Messages</th><th className={th}>Auto-delete</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className={td}><Link className="underline" href={"/admin/usage/users/" + u.id}>{u.email}</Link></td>
                <td className={td}>{u.name}</td>
                <td className={td}>{u.createdAt.toISOString().slice(0, 10)}</td>
                <td className={td}>{u.lastActiveAt ? u.lastActiveAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "-"}</td>
                <td className={td}>{u._count.chats}</td>
                <td className={td}>{u._count.chatMessages}</td>
                <td className={td}>{u.autoDeleteWeekly ? "on" : "off"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
