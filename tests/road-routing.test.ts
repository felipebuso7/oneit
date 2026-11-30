import { describe, expect, it, vi } from "vitest";
import { calculateRoadDistance } from "@/lib/geo/road-routing";

describe("road routing adapter", () => {
  it("uses the provider distance in meters and never substitutes haversine", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "Ok", routes: [{ distance: 32547 }] }), { status: 200 })));
    await expect(calculateRoadDistance({ latitude: -23.55, longitude: -46.63 }, { latitude: -23.56, longitude: -46.64 }, { baseUrl: "https://router.example" })).resolves.toEqual({ distanceMeters: 32547, provider: "OSRM", profile: "driving" });
  });
  it("returns pending when no provider is configured", async () => {
    await expect(calculateRoadDistance({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }, { baseUrl: "" })).resolves.toBeNull();
  });
});
