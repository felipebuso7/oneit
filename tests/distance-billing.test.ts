import { describe, expect, it } from "vitest";
import { buildDistanceBilling } from "../src/lib/field-service/distance-billing";

describe("distância e cobrança de deslocamento", () => {
  it("aplica ida e retorno somente para rota rodoviária confirmada", () => {
    expect(buildDistanceBilling({ oneWayKm: 12.345, method: "ROAD_ROUTING", provider: "test-router", returnMultiplier: 1 })).toEqual({ oneWayKm: 12.345, returnKm: 12.345, billableKm: 24.69, method: "ROAD_ROUTING", provider: "test-router", status: "CALCULATED" });
  });

  it("não transforma linha reta em quilometragem faturável", () => {
    const result = buildDistanceBilling({ oneWayKm: 10, method: "STRAIGHT_LINE", provider: "geolocation" });
    expect(result.billableKm).toBeNull();
    expect(result.status).toBe("NOT_BILLABLE");
  });

  it("mantém cobrança pendente quando o provedor rodoviário não respondeu", () => {
    const result = buildDistanceBilling({ oneWayKm: null, method: "PENDING" });
    expect(result.billableKm).toBeNull();
    expect(result.status).toBe("PENDING_PROVIDER");
  });
});
