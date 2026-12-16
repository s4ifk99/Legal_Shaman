import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import type { SessionState } from "@/lib/coherence/types";
import {
  matchOrganicPartnersFromRecords,
  type OrganicPartnerHit,
} from "@/lib/organic-partners/match";
import { organicPartnerVisibleFor } from "@/lib/organic-partners/visibility";

/**
 * Load active partners from the accounts DB and match by practice area + location.
 * Returns [] when the product is hidden, unless viewerEmail is on the preview list
 * (same gate as /for-firms and checkout).
 */
export async function matchOrganicPartners(
  session: Pick<SessionState, "matterType" | "locationHint" | "locationNation">,
  limit = 5,
  viewerEmail?: string | null,
): Promise<OrganicPartnerHit[]> {
  if (!organicPartnerVisibleFor(viewerEmail)) return [];
  try {
    const records = await accountsPrisma.organicReferralPartner.findMany({
      where: { status: "active" },
      take: 200,
      orderBy: { createdAt: "asc" },
    });
    return matchOrganicPartnersFromRecords(records, session, limit);
  } catch (error) {
    console.error("[organic-partners] match failed:", error);
    return [];
  }
}
