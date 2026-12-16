/**
 * Client-safe organic partner matching (same pattern as sraLive → /api/coherence/sra/search).
 * Keeps Prisma / server-only out of modules imported by "use client" components.
 */
import type { SessionState } from "@/lib/coherence/types";
import type { OrganicPartnerHit } from "@/lib/organic-partners/match";

/**
 * Load matched organic referral partners for Matching Help.
 * Server enforces ORGANIC_PARTNER_PUBLIC and returns [] when the product is hidden.
 */
export async function matchOrganicPartners(
  session: Pick<SessionState, "matterType" | "locationHint" | "locationNation">,
  limit = 5,
): Promise<OrganicPartnerHit[]> {
  try {
    const res = await fetch("/api/organic-partners/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matterType: session.matterType,
        locationHint: session.locationHint || "",
        locationNation: session.locationNation || "",
        limit,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { partners?: OrganicPartnerHit[] };
    return Array.isArray(data.partners) ? data.partners : [];
  } catch {
    return [];
  }
}
