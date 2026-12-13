/**
 * Weekly purge: hard-delete chat history (chats, messages, saved cases) ONLY for users who ticked
 * "Automatically delete my chat history at the end of each week". Everyone else is untouched.
 *
 *   npm run chats:weekly-purge            # apply
 *   npm run chats:weekly-purge -- --dry-run
 *
 * Runs against ACCOUNTS_DATABASE_URL. Installed as infra/home/chats-weekly-purge.timer (Sun 23:30 UK).
 */
import "./load-dotenv";
import { accountsPrisma } from "@/lib/db/accounts";
import { purgeWeeklyOptedIn } from "@/lib/chats/store";

async function main() {
  const dry = process.argv.includes("--dry-run");
  if (dry) {
    const users = await accountsPrisma.user.count({ where: { autoDeleteWeekly: true } });
    const chats = await accountsPrisma.chat.count({ where: { user: { autoDeleteWeekly: true } } });
    console.info(JSON.stringify({ event: "chats_weekly_purge", dryRun: true, users, chats }));
    return;
  }
  const result = await purgeWeeklyOptedIn(accountsPrisma);
  console.info(JSON.stringify({ event: "chats_weekly_purge", dryRun: false, ...result, at: new Date().toISOString() }));
}

main()
  .then(() => accountsPrisma.$disconnect())
  .catch(async (err) => {
    console.error("[chats-weekly-purge] failed:", (err as Error)?.message);
    await accountsPrisma.$disconnect().catch(() => undefined);
    process.exit(1);
  });
