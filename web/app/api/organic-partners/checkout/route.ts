import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isFirmPlanId } from "@/lib/billing/prices";
import {
  createOrganicPartnerCheckout,
  organicPartnerBillingConfigured,
  resolveFirmCheckoutPlan,
} from "@/lib/organic-partners/billing";
import { ORGANIC_PARTNER_PRACTICE_AREAS } from "@/lib/organic-partners/config";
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
  blurb?: string;
  practiceAreas?: string[];
  locationsCovered?: string[];
  /** standard (default Organic Leads) | growth */
  plan?: string;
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

/** Public Checkout for organic referral partners (gated by ORGANIC_PARTNER_PUBLIC / preview emails). */
export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const visible =
    organicPartnerOfferVisible() || organicPartnerVisibleFor(user?.email ?? null);
  if (!visible) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!organicPartnerBillingConfigured()) {
    return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  }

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

  const plan =
    typeof body.plan === "string" && isFirmPlanId(body.plan)
      ? body.plan
      : resolveFirmCheckoutPlan(body.plan);

  try {
    const session = await createOrganicPartnerCheckout({
      firmName,
      contactName: typeof body.contactName === "string" ? body.contactName : null,
      contactEmail,
      website: typeof body.website === "string" ? body.website : null,
      phone: typeof body.phone === "string" ? body.phone : null,
      blurb: typeof body.blurb === "string" ? body.blurb : null,
      practiceAreas,
      locationsCovered,
      plan,
      origin: new URL(req.url).origin,
    });
    if (!session.url) {
      return NextResponse.json({ error: "checkout_url_missing" }, { status: 502 });
    }
    return NextResponse.json({
      url: session.url,
      partnerId: session.partnerId,
      plan: session.plan,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "organic_partner_billing_not_configured") {
      return NextResponse.json(
        {
          error: "billing_not_configured",
          message: "Stripe price for the selected firm plan is not configured.",
        },
        { status: 503 },
      );
    }
    console.error("[organic-partners] checkout failed:", error);
    return NextResponse.json({ error: "checkout_failed" }, { status: 502 });
  }
}
