/**
 * Client-safe Direct Access matching (organic-partners / sraLive pattern).
 * Keeps the large JSON snapshot out of client bundles.
 */
import type { MatterType } from "@/lib/coherence/types";
import type { DirectAccessHit } from "@/lib/direct-access/types";
import { resolveApiUrl } from "@/lib/site/api-url";

export async function matchDirectAccessBarristersClient(
  session: {
    matterType?: MatterType | null;
    locationHint?: string | null;
    locationNation?: string | null;
  },
  limit = 5,
): Promise<DirectAccessHit[]> {
  try {
    const res = await fetch(resolveApiUrl("/api/direct-access/match"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matterType: session.matterType || "unknown",
        locationHint: session.locationHint || "",
        locationNation: session.locationNation || "",
        limit,
      }),
    });
    if (!res.ok) {
      console.warn("[direct-access] match request failed:", res.status);
      return [];
    }
    const data = (await res.json()) as { barristers?: DirectAccessHit[] };
    return Array.isArray(data.barristers) ? data.barristers : [];
  } catch (error) {
    console.warn("[direct-access] match request error:", error);
    return [];
  }
}
