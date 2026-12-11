import { describe, expect, it, vi } from "vitest";
import { getTicketActionState, type TicketActionContext } from "@/lib/field-service/ticket-progress";
import { loadTicketActionStates } from "@/lib/field-service/ticket-progress-query";
import type { SupabaseClient } from "@supabase/supabase-js";

const permissions = { canSchedule: true, canInspectReview: true, canValidate: true, canViewRto: true };
const base: TicketActionContext = {
  ticket: { id: "ticket-1", organizationId: "org-1", operationalStatus: "NEW", administrativeStatus: "OPEN" },
  orders: [], reviewQueue: [], rtos: [], closures: [], permissions,
};
const order = (status = "COMPLETED"): TicketActionContext["orders"][number] => ({ id: "os-1", ticketId: "ticket-1", organizationId: "org-1", status, createdAt: "2026-12-10T10:00:00Z" });
const queue = (status = "PENDING"): TicketActionContext["reviewQueue"][number] => ({ id: "queue-1", ticketId: "ticket-1", serviceOrderId: "os-1", organizationId: "org-1", status });
const rto = (): TicketActionContext["rtos"][number] => ({ id: "rto-1", ticketId: "ticket-1", serviceOrderId: "os-1", organizationId: "org-1", storagePath: "org-1/rto.pdf", generatedAt: "2026-12-10T11:00:00Z" });

describe("getTicketActionState: decisão baseada nos vínculos persistidos", () => {
  it("retorna VIEW_RTO com o relatório relacionado quando o chamado está encerrado", () => {
    const actual = getTicketActionState({ ...base, ticket: { ...base.ticket, administrativeStatus: "CLOSED" }, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")], rtos: [rto()] });
    expect(actual).toEqual({ state: "VIEW_RTO", orderId: "os-1", reportId: "rto-1" });
  });
  it("retorna DATA_INCONSISTENT quando o chamado encerrado não tem RTO", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, administrativeStatus: "CLOSED" }, orders: [order("VALIDATED")] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "CLOSED_TICKET_RTO_NOT_FOUND" });
  });
  it("não cria VIEW_RTO para um vínculo entre RTO, chamado e OS inconsistente", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, administrativeStatus: "CLOSED" }, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")], rtos: [{ ...rto(), serviceOrderId: "os-other" }] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "RTO_RELATION_MISMATCH" });
  });
  it("retorna VALIDATE_OS somente com OS concluída e fila PENDING vinculada", () => {
    expect(getTicketActionState({ ...base, orders: [order()], reviewQueue: [queue()] })).toEqual({ state: "VALIDATE_OS", orderId: "os-1" });
  });
  it("marca OS concluída sem fila persistida como inconsistente, sem fallback Validar OS", () => {
    expect(getTicketActionState({ ...base, orders: [order()], reviewQueue: [] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "COMPLETED_ORDER_WITHOUT_REVIEW_QUEUE" });
  });
  it("marca status da fila incompatível com OS concluída como inconsistente", () => {
    expect(getTicketActionState({ ...base, orders: [order()], reviewQueue: [queue("APPROVED")] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "COMPLETED_ORDER_NOT_PENDING_REVIEW" });
  });
  it("não revela ausência da fila quando o papel não tem permissão para consultá-la", () => {
    expect(getTicketActionState({ ...base, orders: [order()], permissions: { ...permissions, canInspectReview: false, canValidate: false } })).toMatchObject({ state: "ACTION_UNAVAILABLE", code: "REVIEW_STATE_NOT_VISIBLE_TO_USER" });
  });
  it("usa o estado operacional para agendar somente quando não existe OS", () => {
    expect(getTicketActionState(base)).toEqual({ state: "SCHEDULE_VISIT" });
    expect(getTicketActionState({ ...base, permissions: { ...permissions, canSchedule: false } })).toMatchObject({ state: "ACTION_UNAVAILABLE", code: "SCHEDULING_NOT_AUTHORIZED" });
  });
  it("não trata chamado concluído sem OS como ação operacional comum", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, operationalStatus: "TECHNICALLY_COMPLETED" } })).toMatchObject({ state: "DATA_INCONSISTENT", code: "COMPLETED_TICKET_WITHOUT_ORDER" });
  });
  it("mantém acompanhamento para chamado agendado e vinculado a OS", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, operationalStatus: "SCHEDULED" }, orders: [order("DISPATCHED")] })).toEqual({ state: "OPEN_TICKET" });
  });
  it("mantém geração e encerramento de RTO conforme estado validado persistido", () => {
    expect(getTicketActionState({ ...base, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")] })).toEqual({ state: "GENERATE_RTO", orderId: "os-1" });
    expect(getTicketActionState({ ...base, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")], rtos: [rto()] })).toEqual({ state: "CLOSE_TICKET", orderId: "os-1", reportId: "rto-1" });
  });
  it("detecta OS validada com fila ainda pendente", () => {
    expect(getTicketActionState({ ...base, orders: [order("VALIDATED")], reviewQueue: [queue("PENDING")] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "VALIDATED_ORDER_REVIEW_NOT_APPROVED" });
  });
  it("detecta vínculo de OS em organização diferente", () => {
    expect(getTicketActionState({ ...base, orders: [{ ...order(), organizationId: "org-other" }] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "ORDER_TICKET_OR_TENANT_MISMATCH" });
  });
  it("detecta vínculo de fila de validação de outra organização", () => {
    expect(getTicketActionState({ ...base, orders: [order()], reviewQueue: [{ ...queue(), organizationId: "org-other" }] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "REVIEW_QUEUE_RELATION_MISMATCH" });
  });
  it("detecta encerramento apontando para RTO ou OS diferentes", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, administrativeStatus: "CLOSED" }, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")], rtos: [rto()], closures: [{ id: "closure-1", ticketId: "ticket-1", serviceOrderId: "os-1", reportId: "rto-other", organizationId: "org-1" }] })).toMatchObject({ state: "DATA_INCONSISTENT", code: "CLOSURE_RTO_RELATION_MISMATCH" });
  });
  it("retorna ACTION_UNAVAILABLE para RTO existente sem autorização de consulta", () => {
    expect(getTicketActionState({ ...base, ticket: { ...base.ticket, administrativeStatus: "CLOSED" }, orders: [order("VALIDATED")], reviewQueue: [queue("APPROVED")], rtos: [rto()], permissions: { ...permissions, canViewRto: false } })).toMatchObject({ state: "ACTION_UNAVAILABLE", code: "RTO_VIEW_NOT_AUTHORIZED" });
  });
});

function mockSupabase(tables: Record<string, object[]>, errorTable?: string) {
  const calls: string[] = [];
  const client = {
    from(table: string) {
      calls.push(table);
      let rows = tables[table] ?? [];
      const error = table === errorTable ? { code: "42501", message: "row level security policy denied" } : null;
      const query = {
        select() { return query; },
        in(column: string, values: string[]) { rows = rows.filter((row) => values.includes(String((row as Record<string, unknown>)[column]))); return query; },
        order() { return query; },
        range(start: number, end: number) { return Promise.resolve({ data: rows.slice(start, end + 1), error }); },
        then(resolve: (value: { data: object[]; error: typeof error }) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: rows, error }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe("loadTicketActionStates: origem de dados e falhas de relação", () => {
  const row = { id: "ticket-1", organization_id: "org-1", operational_status: "TECHNICALLY_COMPLETED", administrative_status: "OPEN" };
  const access = { canScheduleOrganizations: new Set(["org-1"]), canInspectReviewOrganizations: new Set(["org-1"]), canValidateOrganizations: new Set(["org-1"]), canViewRtoOrganizations: new Set(["org-1"]) };
  it("consulta OS, fila de validação e RTO e só então decide VALIDATE_OS", async () => {
    const { client, calls } = mockSupabase({
      service_orders: [{ id: "os-1", ticket_id: "ticket-1", organization_id: "org-1", status: "COMPLETED", created_at: "2026-12-10T10:00:00Z" }],
      field_service_review_queue: [{ id: "queue-1", ticket_id: "ticket-1", organization_id: "org-1", service_order_id: "os-1", status: "PENDING" }],
      field_service_rto_reports: [],
    });
    expect((await loadTicketActionStates(client, [row], access).then((states) => states.get("ticket-1")))?.state).toBe("VALIDATE_OS");
    expect(calls).toEqual(["service_orders", "field_service_rto_reports", "field_service_ticket_closures", "field_service_review_queue"]);
  });
  it("não consulta a fila restrita por RLS para usuário sem permissão e não inventa diagnóstico de ausência", async () => {
    const { client, calls } = mockSupabase({ service_orders: [{ id: "os-1", ticket_id: "ticket-1", organization_id: "org-1", status: "COMPLETED", created_at: "2026-12-10T10:00:00Z" }], field_service_rto_reports: [] });
    const noReviewPermission = { ...access, canInspectReviewOrganizations: new Set<string>(), canValidateOrganizations: new Set<string>() };
    expect((await loadTicketActionStates(client, [row], noReviewPermission)).get("ticket-1")).toMatchObject({ state: "ACTION_UNAVAILABLE", code: "REVIEW_STATE_NOT_VISIBLE_TO_USER" });
    expect(calls).not.toContain("field_service_review_queue");
  });
  it("propaga erro de RLS/banco com código em vez de mascarar como ausência de vínculo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = mockSupabase({}, "field_service_review_queue");
    await expect(loadTicketActionStates(client, [row], access)).rejects.toThrow("fila de validação (42501)");
    vi.restoreAllMocks();
  });
});
