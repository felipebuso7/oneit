import type { SupabaseClient } from "@supabase/supabase-js";
import { getTicketActionState, type TicketActionContext, type TicketActionState } from "./ticket-progress";

type TicketRow = { id: string; organization_id: string; operational_status: string; administrative_status: string };
type Permissions = { canScheduleOrganizations: Set<string>; canInspectReviewOrganizations: Set<string>; canValidateOrganizations: Set<string>; canViewRtoOrganizations: Set<string> };

function failQuery(label: string, error: { code?: string; message: string }) {
  console.error("[tickets] Falha ao carregar estado das ações", { code: error.code ?? "DATABASE_ERROR", relation: label, message: error.message });
  throw new Error(`Não foi possível confirmar os vínculos de ${label} (${error.code ?? "DATABASE_ERROR"}). Ações da fila indisponíveis.`);
}

/** Reads all relationship inputs through the authenticated, RLS-scoped client. */
export async function loadTicketActionStates(
  supabase: SupabaseClient,
  tickets: TicketRow[],
  permissions: Permissions,
): Promise<Map<string, TicketActionState>> {
  const result = new Map<string, TicketActionState>();
  for (let batch = 0; batch < tickets.length; batch += 100) {
    const subset = tickets.slice(batch, batch + 100);
    const ticketIds = subset.map((ticket) => ticket.id);
    const orders: TicketActionContext["orders"] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("service_orders")
        .select("id,ticket_id,organization_id,status,created_at").in("ticket_id", ticketIds)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 499);
      if (error) failQuery("ordens de serviço", error);
      for (const item of data ?? []) orders.push({ id: item.id, ticketId: item.ticket_id, organizationId: item.organization_id, status: item.status, createdAt: item.created_at });
      if ((data?.length ?? 0) < 500) break;
    }

    const rtos: TicketActionContext["rtos"] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("field_service_rto_reports")
        .select("id,ticket_id,organization_id,service_order_id,storage_path,generated_at").in("ticket_id", ticketIds)
        .order("generated_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 499);
      if (error) failQuery("relatórios RTO", error);
      for (const item of data ?? []) rtos.push({ id: item.id, ticketId: item.ticket_id, organizationId: item.organization_id, serviceOrderId: item.service_order_id, storagePath: item.storage_path, generatedAt: item.generated_at });
      if ((data?.length ?? 0) < 500) break;
    }

    const closures: TicketActionContext["closures"] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("field_service_ticket_closures")
        .select("id,ticket_id,organization_id,service_order_id,report_id").in("ticket_id", ticketIds)
        .range(offset, offset + 499);
      if (error) failQuery("vínculos de encerramento", error);
      for (const item of data ?? []) closures.push({ id: item.id, ticketId: item.ticket_id, organizationId: item.organization_id, serviceOrderId: item.service_order_id, reportId: item.report_id });
      if ((data?.length ?? 0) < 500) break;
    }

    const inspectableTickets = subset.filter((ticket) => permissions.canInspectReviewOrganizations.has(ticket.organization_id));
    const reviewQueue: TicketActionContext["reviewQueue"] = [];
    for (let offset = 0; offset < inspectableTickets.length; offset += 100) {
      const queueTicketIds = inspectableTickets.slice(offset, offset + 100).map((ticket) => ticket.id);
      const { data, error } = await supabase.from("field_service_review_queue")
        .select("id,ticket_id,organization_id,service_order_id,status").in("ticket_id", queueTicketIds);
      if (error) failQuery("fila de validação", error);
      for (const item of data ?? []) reviewQueue.push({ id: item.id, ticketId: item.ticket_id, organizationId: item.organization_id, serviceOrderId: item.service_order_id, status: item.status });
    }

    for (const ticket of subset) {
      const context: TicketActionContext = {
        ticket: { id: ticket.id, organizationId: ticket.organization_id, operationalStatus: ticket.operational_status, administrativeStatus: ticket.administrative_status },
        orders: orders.filter((item) => item.ticketId === ticket.id),
        reviewQueue: reviewQueue.filter((item) => item.ticketId === ticket.id),
        rtos: rtos.filter((item) => item.ticketId === ticket.id),
        closures: closures.filter((item) => item.ticketId === ticket.id),
        permissions: {
          canSchedule: permissions.canScheduleOrganizations.has(ticket.organization_id),
          canInspectReview: permissions.canInspectReviewOrganizations.has(ticket.organization_id),
          canValidate: permissions.canValidateOrganizations.has(ticket.organization_id),
          canViewRto: permissions.canViewRtoOrganizations.has(ticket.organization_id),
        },
      };
      const action = getTicketActionState(context);
      if (action.state === "DATA_INCONSISTENT") {
        console.error("[tickets] Relações operacionais inconsistentes", { ticketId: ticket.id, organizationId: ticket.organization_id, code: action.code, serviceOrderId: action.orderId ?? null, reportId: action.reportId ?? null });
      }
      result.set(ticket.id, action);
    }
  }
  return result;
}
