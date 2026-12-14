export type FieldServiceRtoParents = {
  id: string;
  organization_id: string;
  ticket_id: string;
  service_order_id: string;
  report_version: number;
  generated_at: string;
  sha256: string | null;
  ticket: {
    id: string;
    organization_id: string;
    operational_status: string;
    administrative_status?: string;
    ticket_number?: string | null;
  } | null;
  service_order: {
    id: string;
    organization_id: string;
    ticket_id: string;
    technician_id?: string | null;
  } | null;
};

/**
 * A report is visible only while its canonical ticket and service order are
 * both readable and all three rows belong to the same organization. A
 * cancelled ticket is removed from the operational queue; administratively
 * closed tickets remain valid historical parents for their RTOs.
 */
export function isEligibleFieldServiceRto(
  report: FieldServiceRtoParents,
): report is FieldServiceRtoParents & {
  ticket: NonNullable<FieldServiceRtoParents["ticket"]>;
  service_order: NonNullable<FieldServiceRtoParents["service_order"]>;
} {
  const { ticket, service_order: order } = report;
  return Boolean(
    ticket &&
    order &&
    ticket.id === report.ticket_id &&
    order.id === report.service_order_id &&
    order.ticket_id === report.ticket_id &&
    report.organization_id === ticket.organization_id &&
    report.organization_id === order.organization_id &&
    ticket.operational_status !== "CANCELLED",
  );
}
