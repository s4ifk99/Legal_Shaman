import "server-only";
import { accountsPrisma } from "@/lib/db/accounts";
import type { SessionState } from "@/lib/coherence/types";
import {
  matchOrganicPartnersFromRecords,
  type OrganicPartnerHit,
} from "@/lib/organic-partners/match";
import { organicPartnerPublic } from "@/lib/organic-partners/visibility";

/**
 * Load active partners from the accounts DB and match by practice area + location.
 * Returns [] when the product flag is off (matching stays data-driven; flag gates serving).
 */
export async function matchOrganicPartners(
  session: Pick<SessionState, "matterType" | "locationHint" | "locationNation">,
  limit = 5,
): Promise<OrganicPartnerHit[]> {
  if (!organicPartnerPublic()) return [];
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
