/**
 * Bulk UK postcode -> lat/lng via postcodes.io (public, keyless). Used only by the import job.
 */
export type LatLng = { latitude: number; longitude: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function bulkGeocodePostcodes(
  postcodes: string[],
  opts: { batchSize?: number; pauseMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<{ found: Map<string, LatLng>; failedBatches: number }> {
  const batchSize = Math.min(100, opts.batchSize ?? 100);
  const pauseMs = opts.pauseMs ?? 150;
  const f = opts.fetchImpl ?? fetch;
  const found = new Map<string, LatLng>();
  let failedBatches = 0;
  const unique = [...new Set(postcodes.map((p) => p.trim().toUpperCase()).filter(Boolean))];
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const res = await f("https://api.postcodes.io/postcodes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ postcodes: batch }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as {
          result?: Array<{ query: string; result: { latitude: number | null; longitude: number | null } | null }>;
        };
        for (const r of json.result ?? []) {
          const lat = r.result?.latitude;
          const lng = r.result?.longitude;
          if (typeof lat === "number" && typeof lng === "number") {
            found.set(r.query.trim().toUpperCase(), { latitude: lat, longitude: lng });
          }
        }
        ok = true;
      } catch {
        await sleep(1000 * (attempt + 1));
      }
    }
    if (!ok) failedBatches++;
    if (pauseMs) await sleep(pauseMs);
  }
  return { found, failedBatches };
}
