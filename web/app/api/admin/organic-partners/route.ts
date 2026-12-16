import { NextResponse } from "next/server";
import { requireAdminApiRequest } from "@/lib/admin/auth";
import { accountsPrisma } from "@/lib/db/accounts";
import {
  createAndSendOrganicPartnerInvoice,
  organicPartnerBillingConfigured,
} from "@/lib/organic-partners/billing";
import { ORGANIC_PARTNER_PRACTICE_AREAS } from "@/lib/organic-partners/config";
import { asStringArray, partnerEffectiveStatus } from "@/lib/organic-partners/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List organic referral partners (admin). */
export async function GET(req: Request) {
  const denied = await requireAdminApiRequest(req);
  if (denied) return denied;
  const partners = await accountsPrisma.organicReferralPartner.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const now = new Date();
  return NextResponse.json({
    billingConfigured: organicPartnerBillingConfigured(),
    partners: partners.map((p) => ({
      ...p,
      practiceAreas: asStringArray(p.practiceAreas),
      locationsCovered: asStringArray(p.locationsCovered),
      effectiveStatus: partnerEffectiveStatus(p.status, p.endsAt, now),
    })),
  });
}

type Body = {
  firmName?: string;
  contactName?: string;
  contactEmail?: string;
  website?: string;
  phone?: string;
  blurb?: string;
  practiceAreas?: string[];
  locationsCovered?: string[];
  collectionMethod?: "charge_automatically" | "send_invoice";
  daysUntilDue?: number;
};

function asAreas(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const allowed = new Set<string>(ORGANIC_PARTNER_PRACTICE_AREAS);
  return v
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => allowed.has(s));
}

function asLocations(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

/**
 * Create a partner and send a Stripe invoice (card auto-charge or send_invoice for card/bank pay).
 * Stripe Dashboard invoice reminders apply for send_invoice.
 */
export async function POST(req: Request) {
  const denied = await requireAdminApiRequest(req);
  if (denied) return denied;
  if (!organicPartnerBillingConfigured()) {
    return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as Body;
  const firmName = typeof body.firmName === "string" ? body.firmName.trim() : "";
  const contactEmail =
    typeof body.contactEmail === "string" ? body.contactEmail.trim().toLowerCase() : "";
  if (!firmName || !contactEmail) {
    return NextResponse.json({ error: "firm_and_email_required" }, { status: 400 });
  }
  const practiceAreas = asAreas(body.practiceAreas);
  if (practiceAreas.length === 0) {
    return NextResponse.json({ error: "practice_areas_required" }, { status: 400 });
  }
  const collectionMethod =
    body.collectionMethod === "charge_automatically" ? "charge_automatically" : "send_invoice";

  try {
    const result = await createAndSendOrganicPartnerInvoice({
      firmName,
      contactName: typeof body.contactName === "string" ? body.contactName : null,
      contactEmail,
      website: typeof body.website === "string" ? body.website : null,
      phone: typeof body.phone === "string" ? body.phone : null,
      blurb: typeof body.blurb === "string" ? body.blurb : null,
      practiceAreas,
      locationsCovered: asLocations(body.locationsCovered),
      collectionMethod,
      daysUntilDue: typeof body.daysUntilDue === "number" ? body.daysUntilDue : 14,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[organic-partners] admin invoice failed:", error);
    return NextResponse.json(
      { error: "invoice_failed", detail: error instanceof Error ? error.message : "unknown" },
      { status: 502 },
    );
  }
}
