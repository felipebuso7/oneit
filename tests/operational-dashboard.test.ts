import { describe, expect, it } from "vitest";
import { operationalDashboardMetrics } from "@/domain/dashboard/operational";

describe("dashboard operacional", () => {
  it("agrupa solicitações por polo, região, serviço e técnico usando dados persistidos", () => {
    const metrics = operationalDashboardMetrics({
      tickets: [
        { id: "1", organization_id: "org-1", location_id: "loc-1", service_type_code: "REDE", category_code: null, assigned_technician_id: "tech-1", operational_status: "TECHNICALLY_COMPLETED", administrative_status: "CLOSED", opened_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z" },
        { id: "2", organization_id: "org-1", location_id: "loc-1", service_type_code: "REDE", category_code: null, assigned_technician_id: "tech-1", operational_status: "IN_PROGRESS", administrative_status: "AWAITING_REVIEW", opened_at: "2026-12-02T10:00:00Z", updated_at: "2026-12-02T10:00:00Z" },
      ],
      locations: [{ id: "loc-1", name: "Polo Central", region_id: "reg-1" }], regions: [{ id: "reg-1", name: "Grande São Paulo" }], technicians: [{ id: "tech-1", full_name: "Eder Ponciano" }], materials: [{ ticket_id: "1", material_name: "Cabo CAT6", quantity: 3 }], travel: [{ ticket_id: "1", one_way_km: 5.3, total_km: 10.6 }], closedEvents: [{ ticket_id: "1", created_at: "2026-12-02T11:00:00Z" }], fromMs: Date.parse("2026-12-01T00:00:00Z"), toMs: Date.parse("2026-12-31T23:59:59Z"),
    });
    expect(metrics.kpis.closedTickets).toBe(1); expect(metrics.kpis.backlog).toBe(1); expect(metrics.kpis.averageKm).toBe(5.3); expect(metrics.charts.topPoles[0]).toEqual({ label: "Polo Central", value: 2 }); expect(metrics.charts.closedByTechnician[0]).toEqual({ label: "Eder Ponciano", value: 1 }); expect(metrics.charts.topMaterials[0]).toEqual({ label: "Cabo CAT6", value: 3 });
  });

  it("não inventa visitas improdutivas sem status oficial persistido", () => {
    const metrics = operationalDashboardMetrics({ tickets: [], locations: [], regions: [], technicians: [], materials: [], travel: [], closedEvents: [], fromMs: null, toMs: null });
    expect(metrics.kpis.unproductiveVisits).toBeNull();
  });

  it("não conta cancelados, duplicados ou inválidos como fechados", () => {
    const metrics = operationalDashboardMetrics({
      tickets: [{ id: "cancelled", organization_id: "org-1", location_id: "loc-1", service_type_code: null, category_code: null, assigned_technician_id: null, operational_status: "CANCELLED", administrative_status: "CLOSED", opened_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }],
      locations: [], regions: [], technicians: [], materials: [], travel: [], closedEvents: [{ ticket_id: "cancelled", created_at: "2026-12-01T00:00:00Z" }], fromMs: null, toMs: null,
    });
    expect(metrics.kpis.closedTickets).toBe(0);
    expect(metrics.kpis.backlog).toBe(0);
  });
});
