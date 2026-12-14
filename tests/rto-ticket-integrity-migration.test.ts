import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261214160000_ticket_location_and_rto_integrity.sql", "utf8");
const ticketActions = readFileSync("src/app/(portal)/portal/tickets/actions.ts", "utf8");
const rtoApi = readFileSync("src/app/api/field-service/rto/route.ts", "utf8");
const rtoPage = readFileSync("src/app/(portal)/portal/field-service-reports/page.tsx", "utf8");
const eligibility = readFileSync("src/lib/field-service/rto-eligibility.ts", "utf8");

describe("contratos de integridade entre solicitantes, chamados, OS e RTO", () => {
  it("declara FKs compostas para impedir vínculos entre organizações", () => {
    expect(migration).toContain("foreign key (location_id, organization_id)");
    expect(migration).toContain("foreign key (location_id, organization_id, customer_id)");
    expect(migration).toContain("foreign key (requester_collaborator_id, organization_id, customer_id)");
    expect(migration).toContain("foreign key (ticket_id, organization_id)");
    expect(migration).toContain("foreign key (service_order_id, ticket_id, organization_id)");
    expect(migration).toContain("not valid");
  });

  it("bloqueia RTO sem chamado/OS válidos, cancelado ou em outra organização", () => {
    expect(migration).toContain("RTO_PARENT_TICKET_NOT_FOUND");
    expect(migration).toContain("RTO_PARENT_ORDER_NOT_FOUND");
    expect(migration).toContain("RTO_PARENT_TICKET_CANCELLED");
    expect(migration).toContain("RTO_PARENT_INTEGRITY");
    expect(migration).toContain("t.operational_status <> 'CANCELLED'");
  });

  it("oculta RTOs canceladas também por RLS em consultas diretas", () => {
    expect(migration).toContain("create policy \"members read valid field service rto\"");
    expect(migration).toContain("public.is_organization_member(organization_id)");
    expect(migration).toContain("public.is_visible_field_service_rto(id, organization_id)");
    expect(migration).toContain("create policy \"managers create field service rto\"");
    expect(rtoPage).toContain('.neq("ticket.operational_status", "CANCELLED")');
    expect(eligibility).toContain('ticket.operational_status !== "CANCELLED"');
  });

  it("mantém o cancelamento como remoção lógica e invalida a tela de RTOs", () => {
    expect(migration).toContain("TICKET_PHYSICAL_DELETE_FORBIDDEN");
    expect(ticketActions).toContain('revalidatePath("/portal/field-service-reports")');
    expect(ticketActions).toContain("Chamado removido da fila e cancelado");
  });

  it("grava auditoria append-only com polo anterior/novo e ator", () => {
    expect(migration).toContain("COLLABORATOR_LOCATION_CHANGED");
    expect(migration).toContain("before_value, after_value, source");
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain("TICKET_LOCATION_CHANGED");
  });

  it("revalida as telas derivadas e não serve conteúdo RTO em cache", () => {
    expect(ticketActions).toContain('revalidatePath("/portal/field-service-reports")');
    expect(rtoApi).toContain('"Cache-Control": "no-store"');
    expect(rtoPage).toContain('export const dynamic = "force-dynamic"');
  });

  it("valida acesso direto por ID no servidor, sob sessão e vínculo elegível", () => {
    expect(rtoApi).toContain("supabase.auth.getUser()");
    expect(rtoApi).toContain('.eq("id", reportId.data)');
    expect(rtoApi).toContain("RLS verifies the report's ticket and order parent");
    expect(rtoApi).toContain('reply(404, "RTO_NOT_FOUND")');
    expect(migration).toContain("public.is_visible_field_service_rto");
  });

  it("não propaga o polo atual do solicitante para tickets, OSs ou snapshots RTO", () => {
    expect(migration).not.toMatch(/update\s+public\.(tickets|service_orders|field_service_rto_reports)\s+set\s+location_id/i);
    expect(migration).toMatch(/o polo do solicitante e a localidade do chamado\s+-- são referências distintas/);
  });
});
