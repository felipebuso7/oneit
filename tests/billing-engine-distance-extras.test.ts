import { describe, expect, it } from "vitest";
import { buildBillingSummary } from "@/lib/field-service/billing-engine";

describe("composição centralizada do BM", () => {
  it("aplica franquia de 50 km e cobra somente o excedente", () => {
    const summary = buildBillingSummary("2026-11", [{
      id: "order-1", ticket: "FSM-1", title: "Atendimento", completedAt: "2026-11-20", state: "Concluído", administrativeStatus: "CLOSED",
      servicePrice: 100, distanceOneWayKm: 40, distanceReturnKm: 40, distanceUnitPrice: 2,
    }]);
    expect(summary.distanceTotal).toBe(80);
    expect(summary.extraKm).toBe(30);
    expect(summary.distanceExtraTotal).toBe(60);
    expect(summary.total).toBe(160);
  });

  it("preserva zero extra em deslocamento dentro da franquia", () => {
    const summary = buildBillingSummary("2026-11", [{
      id: "order-2", ticket: "FSM-2", title: "Atendimento", completedAt: "2026-11-20", state: "Concluído", administrativeStatus: "CLOSED",
      servicePrice: 100, distanceOneWayKm: 25, distanceReturnKm: 25, distanceUnitPrice: 2,
    }]);
    expect(summary.extraKm).toBe(0);
    expect(summary.distanceExtraTotal).toBe(0);
    expect(summary.total).toBe(100);
  });
});
