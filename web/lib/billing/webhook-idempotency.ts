import "server-only";

import { accountsPrisma } from "@/lib/db/accounts";
import { ensureBillingSchema } from "@/lib/billing/schema";

export { invoiceSubscriptionId } from "@/lib/billing/webhook-utils";

/**
 * Record a Stripe event id so duplicate deliveries are no-ops.
 * Returns true when this delivery should run handlers; false when already processed.
 */
export async function claimStripeWebhookEvent(eventId: string, eventType: string): Promise<boolean> {
  const id = eventId.trim();
  if (!id) return true;
  await ensureBillingSchema();
  try {
    await accountsPrisma.$executeRawUnsafe(
      `INSERT INTO "stripe_webhook_events" ("event_id", "event_type") VALUES ($1, $2)`,
      id,
      eventType.slice(0, 64),
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Unique violation → already processed (Postgres 23505 / Prisma P2002 text).
    if (/unique|duplicate|23505|P2002/i.test(message)) return false;
    throw error;
  }
}

/** Drop a claimed event so Stripe can retry after a handler failure. */
export async function releaseStripeWebhookEvent(eventId: string): Promise<void> {
  const id = eventId.trim();
  if (!id) return;
  await ensureBillingSchema();
  await accountsPrisma.$executeRawUnsafe(
    `DELETE FROM "stripe_webhook_events" WHERE "event_id" = $1`,
    id,
  ).catch(() => null);
}
