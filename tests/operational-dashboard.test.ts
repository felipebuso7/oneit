import { describe, expect, it } from "vitest";
import { dashboardTicketLocationId, operationalDashboardMetrics } from "@/domain/dashboard/operational";

describe("dashboard operacional", () => {
  it("usa o polo cadastral atual em chamados não encerrados e preserva o polo histórico dos encerrados", () => {
    const activeTicket = {
      id: "open-ana", organization_id: "org-1", location_id: "old-pole", current_requester_location_id: "current-pole",
      service_type_code: "REDE", category_code: null, assigned_technician_id: null, operational_status: "ASSIGNED",
      administrative_status: "AWAITING_TRIAGE", opened_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z",
    };
    const closedTicket = { ...activeTicket, id: "closed-ana", administrative_status: "CLOSED" };
    const metrics = operationalDashboardMetrics({
      tickets: [activeTicket, closedTicket],
      locations: [{ id: "old-pole", name: "0359 - VL. BELA", region_id: null }, { id: "current-pole", name: "0319 - PONTE PEQUENA", region_id: null }],
      regions: [], technicians: [], materials: [], travel: [], closedEvents: [], fromMs: null, toMs: null,
    });

    expect(dashboardTicketLocationId(activeTicket)).toBe("current-pole");
    expect(dashboardTicketLocationId(closedTicket)).toBe("old-pole");
    expect(metrics.charts.topPoles).toEqual([
      { label: "0319 - PONTE PEQUENA", value: 1 },
      { label: "0359 - VL. BELA", value: 1 },
    ]);
  });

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

  it("limita rankings a cinco linhas e exclui estados não operacionais", () => {
    const tickets = Array.from({ length: 7 }, (_, index) => ({ id: String(index), organization_id: "org-1", location_id: `loc-${index}`, service_type_code: `SVC-${index}`, category_code: null, assigned_technician_id: null, operational_status: "IN_PROGRESS", administrative_status: "OPEN", opened_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }));
    tickets.push({ id: "cancelled", organization_id: "org-1", location_id: "loc-cancelled", service_type_code: "CANCELLED-SERVICE", category_code: null, assigned_technician_id: null, operational_status: "CANCELLED", administrative_status: "CLOSED", opened_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" });
    const metrics = operationalDashboardMetrics({
      tickets: tickets.map(t => ({ ...t, service_offering_id: t.id, offering: { id: t.id, name: t.service_type_code, code: t.service_type_code } })),
      orders: tickets.map(t => ({ id: t.id, organization_id: t.organization_id, ticket_id: t.id, status: "IN_SERVICE" })),
      locations: tickets.map((ticket) => ({ id: ticket.location_id, name: ticket.location_id, region_id: null })), regions: [], technicians: [], materials: [], travel: [], closedEvents: [], fromMs: null, toMs: null });
    expect(metrics.charts.topServices).toHaveLength(5);
    expect(metrics.metadata.rankingTotals.topServices).toBe(7);
    expect(metrics.charts.topServices.some((row) => row.label === "CANCELLED-SERVICE")).toBe(false);
  });
});


it("conta OS distintas por serviço oficial e separa o total de chamados do período", () => {
  const ticket = { id: "a", organization_id: "org", location_id: "l", assigned_technician_id: null,
    operational_status: "ASSIGNED", administrative_status: "OPEN", opened_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-01T12:00:00Z", service_type_code: "02", category_code: null,
    service_offering_id: "svc", offering: { id: "svc", code: "02", name: "Reparo de ponto de rede" } };
  const order = { id: "1", ticket_id: "a", organization_id: "org", status: "DISPATCHED" };
  const input = {
    tickets: [ticket, { ...ticket, id: "b", operational_status: "CANCELLED" },
      { ...ticket, id: "c", administrative_status: "CLOSED" },
      { ...ticket, id: "d", service_offering_id: null, offering: null },
      { ...ticket, id: "e", service_offering_id: "other", offering: { ...ticket.offering, id: "other", code: "01" } }],
    orders: [order, order, { ...order, id: "2" }, { ...order, id: "3", organization_id: "other" },
      ...["COMPLETED", "VALIDATED", "CANCELLED"].map(status => ({ ...order, id: status, status })),
      ...["b","c","d","e","missing"].map(ticket_id => ({ ...order, id: ticket_id, ticket_id }))],
    locations: [], regions: [], technicians: [], materials: [], travel: [], closedEvents: [], fromMs: null, toMs: null
  };
  const result = operationalDashboardMetrics(input);
  expect(result.metadata.recordsConsidered).toBe(4);
  expect(result.charts.topServices).toMatchObject([
    { service_id: "svc", label: ticket.offering.name, value: 2 },
    { service_id: "other", label: ticket.offering.name, value: 1 },
    { service_id: null, label: "Serviço não identificado", value: 1 }
  ]);
  const empty = operationalDashboardMetrics({ ...input, fromMs: Date.parse("2026-12-02T00:00:00Z") });
  expect(empty.metadata.recordsConsidered).toBe(0);
  expect(empty.charts.topServices).toEqual([]);
});
