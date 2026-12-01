import { describe, expect, it } from "vitest";
import { estimateRoadRoundTrip } from "@/lib/geo/road-routing";

describe("road route financial contract", () => {
  it.each([[10000, 20000], [32500, 65000], [125750, 251500], [450, 900], [32547, 65094]])("mirrors the confirmed outbound route (%s m)", (outbound, total) => {
    expect(estimateRoadRoundTrip(outbound)).toEqual({ outboundMeters: outbound, estimatedReturnMeters: outbound, estimatedTotalMeters: total });
  });
  it("rejects non-finite or negative provider values", () => {
    expect(estimateRoadRoundTrip(-1)).toBeNull();
    expect(estimateRoadRoundTrip(Number.NaN)).toBeNull();
  });
});
