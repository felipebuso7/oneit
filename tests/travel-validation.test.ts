import { describe, expect, it } from "vitest";
import { isPlaceholderAddress, parseDistanceKm, validateTravelReview } from "@/lib/field-service/travel-validation";

describe("field service travel review", () => {
  it.each([["0", 0], ["0,3", 0.3], ["25", 25], ["25,01", 25.01]])("parses %s as %s km", (value, expected) => expect(parseDistanceKm(value)).toBe(expected));
  it("distinguishes null from zero and rejects placeholders", () => {
    expect(parseDistanceKm(null)).toBeNull();
    expect(parseDistanceKm(0)).toBe(0);
    expect(isPlaceholderAddress("Endereço não disponível (coordenada preservada)")).toBe(true);
  });
  it("requires complete, confirmed travel data", () => {
    expect(validateTravelReview({ originAddress: "Rua A, 1", destinationAddress: "Polo B", travelStartedAt: "2026-12-01T10:00:00Z", checkedInAt: "2026-12-01T10:15:00Z", oneWayKm: "0,3", routeStatus: "CALCULATED" })).toEqual([]);
    expect(validateTravelReview({ originAddress: "", destinationAddress: "Polo B", oneWayKm: 0, routeStatus: "MANUALLY_CONFIRMED" })).toContain("ORIGIN_ADDRESS_REQUIRED");
    expect(validateTravelReview({ originAddress: "Rua A", destinationAddress: "Polo B", oneWayKm: 25, routeStatus: "MANUALLY_CONFIRMED" })).toContain("MANUAL_REASON_REQUIRED");
  });
});
