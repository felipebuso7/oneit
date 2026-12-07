const deletable = new Set(["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED", "PENDING_CUSTOMER", "PENDING_ACCESS", "PENDING_MATERIAL", "PENDING_THIRD_PARTY", "PENDING_CLIENT_IT", "WAITING_AUTHORIZATION", "RESCHEDULED"]);

type CancellationContext = {
  can_manage: boolean;
  is_master: boolean;
  administrative_status: string;
  operational_status: string;
};

// Presentation only. The cancellation RPC rechecks role, tenant and version.
export function canOfferTicketCancellation(ticket: CancellationContext): boolean {
  return ticket.can_manage && ticket.operational_status !== "CANCELLED" && (
    ticket.is_master || (ticket.administrative_status !== "CLOSED" && deletable.has(ticket.operational_status))
  );
}
