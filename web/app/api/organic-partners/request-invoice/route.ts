import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { ORGANIC_PARTNER_PRACTICE_AREAS } from "@/lib/organic-partners/config";
import { createOrganicPartnerInvoiceRequest } from "@/lib/organic-partners/invoice-request";
import {
  organicPartnerOfferVisible,
  organicPartnerVisibleFor,
} from "@/lib/organic-partners/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  firmName?: string;
  contactName?: string;
  contactEmail?: string;
  website?: string;
  phone?: string;
  practiceAreas?: string[];
  locationsCovered?: string[];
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
 * Public invoice request for organic referral partners.
 * Stores a pending partner and notifies the team so an admin can send a Stripe invoice
 * from /admin/organic-partners. Does not create or send a Stripe invoice itself.
 * Gated by ORGANIC_PARTNER_PUBLIC / preview emails (same as Checkout).
 */
export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const visible =
    organicPartnerOfferVisible() || organicPartnerVisibleFor(user?.email ?? null);
  if (!visible) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Body;
  const firmName = typeof body.firmName === "string" ? body.firmName.trim() : "";
  const contactEmail =
    typeof body.contactEmail === "string" ? body.contactEmail.trim().toLowerCase() : "";
  if (!firmName || firmName.length < 2) {
    return NextResponse.json({ error: "firm_name_required" }, { status: 400 });
  }
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return NextResponse.json({ error: "contact_email_required" }, { status: 400 });
  }

  const practiceAreas = asAreas(body.practiceAreas);
  const locationsCovered = asLocations(body.locationsCovered);
  if (practiceAreas.length === 0) {
    return NextResponse.json({ error: "practice_areas_required" }, { status: 400 });
  }

  try {
    const result = await createOrganicPartnerInvoiceRequest({
      firmName,
      contactName: typeof body.contactName === "string" ? body.contactName : null,
      contactEmail,
      website: typeof body.website === "string" ? body.website : null,
      phone: typeof body.phone === "string" ? body.phone : null,
      practiceAreas,
      locationsCovered,
    });
    return NextResponse.json({ ok: true, partnerId: result.partnerId, emailed: result.emailed });
  } catch (error) {
    console.error("[organic-partners] invoice request failed:", error);
    return NextResponse.json({ error: "invoice_request_failed" }, { status: 502 });
  }
}
