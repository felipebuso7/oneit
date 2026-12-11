export type TicketActionStateName =
  | "VIEW_RTO"
  | "VALIDATE_OS"
  | "GENERATE_RTO"
  | "CLOSE_TICKET"
  | "SCHEDULE_VISIT"
  | "OPEN_TICKET"
  | "VIEW_DETAILS"
  | "ACTION_UNAVAILABLE"
  | "DATA_INCONSISTENT";

export type TicketActionState = {
  state: TicketActionStateName;
  orderId?: string;
  reportId?: string;
  code?: string;
};

export type TicketActionContext = {
  ticket: { id: string; organizationId: string; operationalStatus: string; administrativeStatus: string };
  orders: Array<{ id: string; ticketId: string; organizationId: string; status: string; createdAt: string }>;
  reviewQueue: Array<{ id: string; ticketId: string; serviceOrderId: string; organizationId: string; status: string }>;
  rtos: Array<{ id: string; ticketId: string; serviceOrderId: string; organizationId: string; storagePath: string | null; generatedAt: string }>;
  closures: Array<{ id: string; ticketId: string; serviceOrderId: string; reportId: string; organizationId: string }>;
  permissions: { canSchedule: boolean; canInspectReview: boolean; canValidate: boolean; canViewRto: boolean };
};

/** Decide a queue action only from persisted ticket/order/review/RTO relations. */
export function getTicketActionState(context: TicketActionContext): TicketActionState {
  const { ticket, orders, reviewQueue, rtos, closures, permissions } = context;
  const orderById = new Map(orders.map((order) => [order.id, order]));

  const invalidOrder = orders.find((order) => order.ticketId !== ticket.id || order.organizationId !== ticket.organizationId);
  if (invalidOrder) return { state: "DATA_INCONSISTENT", code: "ORDER_TICKET_OR_TENANT_MISMATCH", orderId: invalidOrder.id };

  const invalidQueue = reviewQueue.find((item) => {
    const order = orderById.get(item.serviceOrderId);
    return item.ticketId !== ticket.id || item.organizationId !== ticket.organizationId
      || !order || order.ticketId !== item.ticketId || order.organizationId !== item.organizationId;
  });
  if (invalidQueue) return { state: "DATA_INCONSISTENT", code: "REVIEW_QUEUE_RELATION_MISMATCH", orderId: invalidQueue.serviceOrderId };

  const invalidRto = rtos.find((report) => {
    const order = orderById.get(report.serviceOrderId);
    return report.ticketId !== ticket.id || report.organizationId !== ticket.organizationId
      || !order || order.ticketId !== report.ticketId || order.organizationId !== report.organizationId;
  });
  if (invalidRto) return { state: "DATA_INCONSISTENT", code: "RTO_RELATION_MISMATCH", orderId: invalidRto.serviceOrderId, reportId: invalidRto.id };

  const invalidClosure = closures.find((closure) => {
    const order = orderById.get(closure.serviceOrderId);
    const report = rtos.find((item) => item.id === closure.reportId);
    return closure.ticketId !== ticket.id || closure.organizationId !== ticket.organizationId
      || !order || order.ticketId !== closure.ticketId || order.organizationId !== closure.organizationId
      || !report || report.ticketId !== closure.ticketId || report.organizationId !== closure.organizationId
      || report.serviceOrderId !== closure.serviceOrderId;
  });
  if (invalidClosure) return { state: "DATA_INCONSISTENT", code: "CLOSURE_RTO_RELATION_MISMATCH", orderId: invalidClosure.serviceOrderId, reportId: invalidClosure.reportId };

  const currentOrder = [...orders].sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id))[0];

  if (ticket.administrativeStatus === "CLOSED") {
    const closure = closures[0];
    const report = closure ? rtos.find((item) => item.id === closure.reportId) : [...rtos].sort((left, right) => right.generatedAt.localeCompare(left.generatedAt) || right.id.localeCompare(left.id))[0];
    if (!report) return { state: "DATA_INCONSISTENT", code: "CLOSED_TICKET_RTO_NOT_FOUND", orderId: currentOrder?.id };
    if (permissions.canInspectReview) {
      const approvedQueue = reviewQueue.find((item) => item.serviceOrderId === report.serviceOrderId && item.status === "APPROVED");
      if (!approvedQueue) return { state: "DATA_INCONSISTENT", code: "RTO_WITHOUT_APPROVED_REVIEW", orderId: report.serviceOrderId, reportId: report.id };
    }
    return permissions.canViewRto
      ? { state: "VIEW_RTO", orderId: report.serviceOrderId, reportId: report.id }
      : { state: "ACTION_UNAVAILABLE", code: "RTO_VIEW_NOT_AUTHORIZED" };
  }

  if (currentOrder?.status === "COMPLETED") {
    if (!permissions.canInspectReview) return { state: "ACTION_UNAVAILABLE", code: "REVIEW_STATE_NOT_VISIBLE_TO_USER" };
    const queue = reviewQueue.find((item) => item.serviceOrderId === currentOrder.id);
    if (!queue || queue.status !== "PENDING") {
      return { state: "DATA_INCONSISTENT", code: queue ? "COMPLETED_ORDER_NOT_PENDING_REVIEW" : "COMPLETED_ORDER_WITHOUT_REVIEW_QUEUE", orderId: currentOrder.id };
    }
    return permissions.canValidate
      ? { state: "VALIDATE_OS", orderId: currentOrder.id }
      : { state: "ACTION_UNAVAILABLE", code: "OS_VALIDATION_NOT_AUTHORIZED" };
  }

  if (ticket.operationalStatus === "TECHNICALLY_COMPLETED" && !currentOrder) {
    return { state: "DATA_INCONSISTENT", code: "COMPLETED_TICKET_WITHOUT_ORDER" };
  }

  if (currentOrder?.status === "VALIDATED") {
    const queue = reviewQueue.find((item) => item.serviceOrderId === currentOrder.id);
    if (queue && queue.status !== "APPROVED") {
      return { state: "DATA_INCONSISTENT", code: "VALIDATED_ORDER_REVIEW_NOT_APPROVED", orderId: currentOrder.id };
    }
    if (permissions.canInspectReview && !queue) {
      return { state: "DATA_INCONSISTENT", code: "VALIDATED_ORDER_WITHOUT_REVIEW_QUEUE", orderId: currentOrder.id };
    }
    const report = rtos.find((item) => item.serviceOrderId === currentOrder.id);
    if (!report?.storagePath?.trim()) return { state: "GENERATE_RTO", orderId: currentOrder.id };
    return { state: "CLOSE_TICKET", orderId: currentOrder.id, reportId: report.id };
  }

  if (!currentOrder && ["NEW", "TRIAGE", "AWAITING_SCHEDULING"].includes(ticket.operationalStatus)) {
    return permissions.canSchedule ? { state: "SCHEDULE_VISIT" } : { state: "ACTION_UNAVAILABLE", code: "SCHEDULING_NOT_AUTHORIZED" };
  }

  if (["SCHEDULED", "ASSIGNED", "TRAVEL_STARTED", "ON_SITE", "WORK_STARTED", "IN_PROGRESS", "AWAITING_CUSTOMER", "AWAITING_MATERIAL", "AWAITING_ACCESS"].includes(ticket.operationalStatus)) {
    return { state: "OPEN_TICKET" };
  }

  return { state: "VIEW_DETAILS" };
}
