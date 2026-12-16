/**
 * Client-safe organic partner matching (same pattern as sraLive → /api/coherence/sra/search).
 * Keeps Prisma / server-only out of modules imported by "use client" components.
 */
import type { SessionState } from "@/lib/coherence/types";
import type { OrganicPartnerHit } from "@/lib/organic-partners/match";
import { resolveApiUrl } from "@/lib/site/api-url";

/**
 * Load matched organic referral partners for Matching Help.
 * Server returns [] when the product is hidden, except for signed-in preview emails.
 * Failures never break Matching Help; they are logged for observability.
 */
export async function matchOrganicPartners(
  session: Pick<SessionState, "matterType" | "locationHint" | "locationNation">,
  limit = 5,
): Promise<OrganicPartnerHit[]> {
  try {
    const res = await fetch(resolveApiUrl("/api/organic-partners/match"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matterType: session.matterType,
        locationHint: session.locationHint || "",
        locationNation: session.locationNation || "",
        limit,
      }),
    });
    if (!res.ok) {
      console.warn("[organic-partners] match request failed:", res.status);
      return [];
    }
    const data = (await res.json()) as { partners?: OrganicPartnerHit[] };
    return Array.isArray(data.partners) ? data.partners : [];
  } catch (error) {
    console.warn("[organic-partners] match request error:", error);
    return [];
  }
}
