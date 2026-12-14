import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isEligibleFieldServiceRto, type FieldServiceRtoParents } from "@/lib/field-service/rto-eligibility";

const makeReport = (overrides: Partial<FieldServiceRtoParents> = {}): FieldServiceRtoParents => ({
  id: "rto-1",
  organization_id: "org-1",
  ticket_id: "ticket-1",
  service_order_id: "order-1",
  report_version: 1,
  generated_at: "2026-12-10T10:00:00Z",
  sha256: "hash",
  ticket: { id: "ticket-1", organization_id: "org-1", ticket_number: "FSM-2026-000001", operational_status: "TECHNICALLY_COMPLETED" },
  service_order: { id: "order-1", organization_id: "org-1", ticket_id: "ticket-1", technician_id: "tech-1" },
  ...overrides,
});

describe("elegibilidade de RTO na leitura", () => {
  it("exibe RTO de chamado existente e OS vinculada no mesmo tenant", () => {
    expect(isEligibleFieldServiceRto(makeReport())).toBe(true);
  });

  it("mantém RTO histórico de chamado administrativamente fechado", () => {
    expect(isEligibleFieldServiceRto(makeReport({ ticket: { ...makeReport().ticket!, operational_status: "TECHNICALLY_COMPLETED", administrative_status: "CLOSED" } }))).toBe(true);
  });

  it("não exibe RTO de chamado cancelado/removido da fila", () => {
    expect(isEligibleFieldServiceRto(makeReport({ ticket: { ...makeReport().ticket!, operational_status: "CANCELLED" } }))).toBe(false);
  });

  it("não exibe RTO sem chamado ou sem OS acessível", () => {
    expect(isEligibleFieldServiceRto(makeReport({ ticket: null }))).toBe(false);
    expect(isEligibleFieldServiceRto(makeReport({ service_order: null }))).toBe(false);
  });

  it("rejeita vínculos inconsistentes de ID, OS, chamado ou organização", () => {
    expect(isEligibleFieldServiceRto(makeReport({ ticket: { ...makeReport().ticket!, id: "other-ticket" } }))).toBe(false);
    expect(isEligibleFieldServiceRto(makeReport({ service_order: { ...makeReport().service_order!, ticket_id: "other-ticket" } }))).toBe(false);
    expect(isEligibleFieldServiceRto(makeReport({ ticket: { ...makeReport().ticket!, organization_id: "org-2" } }))).toBe(false);
    expect(isEligibleFieldServiceRto(makeReport({ service_order: { ...makeReport().service_order!, organization_id: "org-2" } }))).toBe(false);
  });

  it("preserva RTOs válidas de chamados diferentes na mesma listagem", () => {
    const reports = [makeReport(), makeReport({ id: "rto-2", ticket_id: "ticket-2", service_order_id: "order-2", ticket: { id: "ticket-2", organization_id: "org-1", ticket_number: "FSM-2026-000002", operational_status: "ASSIGNED" }, service_order: { id: "order-2", organization_id: "org-1", ticket_id: "ticket-2", technician_id: "tech-2" } })];
    expect(reports.filter(isEligibleFieldServiceRto)).toHaveLength(2);
  });
});

describe("consultas e acesso ao RTO", () => {
  it("usa relações internas obrigatórias com chamado e OS e não usa fallback de UUID", () => {
    const page = readFileSync("src/app/(portal)/portal/field-service-reports/page.tsx", "utf8");
    expect(page).toContain("tickets!field_service_rto_reports_ticket_id_fkey!inner");
    expect(page).toContain("service_orders!field_service_rto_reports_service_order_id_fkey!inner");
    expect(page).toContain('.neq("ticket.operational_status", "CANCELLED")');
    expect(page).toContain(".filter(isEligibleFieldServiceRto)");
    expect(page).toContain("Chamado {report.ticket.ticket_number}");
    expect(page).not.toContain("ticket?.ticket_number ?? report.ticket_id");
  });

  it("deixa a checagem de vínculo no RLS antes de servir o PDF direto", () => {
    const api = readFileSync("src/app/api/field-service/rto/route.ts", "utf8");
    expect(api).toContain("RLS verifies the report's ticket and order parent");
    expect(api).toContain('.select("id, organization_id, service_order_id, ticket_id, report_version, generated_at, sha256")');
    expect(api).toContain("RTO_VALIDATION_UNAVAILABLE");
    expect(api.indexOf("if (!report) return reply(404, \"RTO_NOT_FOUND\")")).toBeLessThan(api.indexOf("storeFieldServiceRtoPdf(supabase, reportId.data)"));
  });
});
