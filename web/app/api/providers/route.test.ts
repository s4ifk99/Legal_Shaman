import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";

// Mock dependencies
vi.mock("@/lib/auth/require-search-auth", () => ({
  requireSearchAuthResponse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("@/lib/coherence/config", () => ({
  coherenceDatabaseUrl: vi.fn(() => "postgresql://test"),
}));

vi.mock("@/lib/coherence/server/guard", () => ({
  coherenceApiGuard: vi.fn(() => null),
}));

vi.mock("@/lib/coherence/server/sra-db", () => ({
  sraQuery: vi.fn(),
}));

vi.mock("@/lib/coherence/sraQuery", () => ({
  resolveSraSearchFlags: vi.fn(() => ({})),
  postcodePrefixesForLocation: vi.fn(() => []),
}));

import { sraQuery } from "@/lib/coherence/server/sra-db";

describe("/api/providers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires location parameter", async () => {
    const req = new Request("http://localhost/api/providers?matter=housing&page=1&limit=10");
    const response = await GET(req);
    const data = await response.json();

    expect(data.providers).toEqual([]);
    expect(data.emptyReason).toBe("no_matches");
  });

  it("filters providers by location", async () => {
    vi.mocked(sraQuery).mockResolvedValue({
      rows: [
        {
          sra_id: "sra:12345",
          name: "Test Law Firm",
          city: "Leeds",
          postcode: "LS1 1AA",
          phone: "01234 567890",
          website: "https://test.com",
          profile_url: "https://sra.org.uk/12345",
          work_area: '["Housing"]',
          score: 25,
        },
      ],
    });

    const req = new Request("http://localhost/api/providers?location=Leeds&matter=housing&page=1&limit=10");
    const response = await GET(req);
    const data = await response.json();

    expect(data.providers).toHaveLength(1);
    expect(data.providers[0].name).toBe("Test Law Firm");
    expect(data.providers[0].city).toBe("Leeds");
  });

  it("supports pagination", async () => {
    vi.mocked(sraQuery).mockResolvedValue({
      rows: Array.from({ length: 10 }, (_, i) => ({
        sra_id: `sra:${i}`,
        name: `Law Firm ${i}`,
        city: "London",
        postcode: "SW1A 1AA",
        phone: "",
        website: "",
        profile_url: "",
        work_area: "",
        score: 15,
      })),
    });

    const req = new Request("http://localhost/api/providers?location=London&page=2&limit=10");
    const response = await GET(req);
    const data = await response.json();

    expect(data.page).toBe(2);
    expect(data.limit).toBe(10);
    expect(data.hasMore).toBe(true);
  });

  it("handles database unavailable gracefully", async () => {
    const { coherenceDatabaseUrl } = await import("@/lib/coherence/config");
    vi.mocked(coherenceDatabaseUrl).mockReturnValue("");

    const req = new Request("http://localhost/api/providers?location=Leeds");
    const response = await GET(req);
    const data = await response.json();

    expect(data.error).toBe("directory_unavailable");
    expect(data.emptyReason).toBe("unavailable");
  });

  it("handles errors gracefully", async () => {
    vi.mocked(sraQuery).mockRejectedValue(new Error("Database error"));

    const req = new Request("http://localhost/api/providers?location=Leeds");
    const response = await GET(req);
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error).toBeTruthy();
    expect(data.emptyReason).toBe("unavailable");
  });
});
