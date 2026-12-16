import { NextResponse } from "next/server";
import { organicPartnerCronSecretOk } from "@/lib/organic-partners/config";
import {
  expireOrganicPartners,
  runOrganicPartnerRenewalTick,
} from "@/lib/organic-partners/renewals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cron tick: expire past-end partners and send ~30-day renewal reminders.
 * Auth: Authorization: Bearer $ORGANIC_PARTNER_CRON_SECRET
 */
export async function POST(req: Request) {
  if (!organicPartnerCronSecretOk(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const expired = await expireOrganicPartners();
    const renewals = await runOrganicPartnerRenewalTick();
    return NextResponse.json({ ok: true, expired, renewals });
  } catch (error) {
    console.error("[organic-partners] tick failed:", error);
    return NextResponse.json({ error: "tick_failed" }, { status: 500 });
  }
}
