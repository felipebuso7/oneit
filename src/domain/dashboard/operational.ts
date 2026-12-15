export type OperationalTicket = {
  id: string;
  organization_id: string;
  location_id: string;
  current_requester_location_id?: string | null;
  service_offering_id?: string | null;
  offering?: { id: string; name: string | null; code: string | null } | null;
  service_type_code: string | null;
  category_code: string | null;
  assigned_technician_id: string | null;
  operational_status: string;
  administrative_status: string;
  opened_at: string;
  updated_at: string;
};

export type OperationalLocation = { id: string; name: string; region_id: string | null };
export type OperationalRegion = { id: string; name: string };
export type OperationalTechnician = { id: string; full_name: string };
export type OperationalMaterial = { ticket_id: string; material_name: string; quantity: number };
export type OperationalTravel = { ticket_id: string; one_way_km: number | null; total_km: number | null };
export type ClosedEvent = { ticket_id: string; created_at: string };

type Rank = { label: string; value: number; detail?: string };

export function dashboardTicketLocationId(ticket: OperationalTicket): string {
  return ticket.administrative_status === "CLOSED"
    ? ticket.location_id
    : ticket.current_requester_location_id || ticket.location_id;
}

function ranked(values: Map<string, number>, limit = 5): Rank[] {
  return [...values.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([label, value]) => ({ label, value }));
}

export function operationalDashboardMetrics(input: {
  tickets: OperationalTicket[];
  orders?: Array<{ id: string; organization_id: string; ticket_id: string; status: string }>;
  locations: OperationalLocation[];
  regions: OperationalRegion[];
  technicians: OperationalTechnician[];
  materials: OperationalMaterial[];
  travel: OperationalTravel[];
  closedEvents: ClosedEvent[];
  fromMs: number | null;
  toMs: number | null;
}) {
  const locationById = new Map(input.locations.map((item) => [item.id, item]));
  const regionById = new Map(input.regions.map((item) => [item.id, item]));
  const technicianById = new Map(input.technicians.map((item) => [item.id, item]));
  const ticketById = new Map(input.tickets.map((item) => [item.id, item]));
  const inPeriod = (value: string) => {
    const time = Date.parse(value);
    return (input.fromMs === null || time >= input.fromMs) && (input.toMs === null || time <= input.toMs);
  };
  const excludedStatuses = new Set(["CANCELLED", "DUPLICATE", "INVALID"]);
  const closedTicketIds = new Set(input.closedEvents.filter((event) => inPeriod(event.created_at) && !excludedStatuses.has(ticketById.get(event.ticket_id)?.operational_status ?? "")).map((event) => event.ticket_id));
  const closedTickets = input.tickets.filter((ticket) => closedTicketIds.has(ticket.id));
  const activeTickets = input.tickets.filter((ticket) => ticket.administrative_status !== "CLOSED" && !["CANCELLED", "DUPLICATE", "INVALID", "OUT_OF_SCOPE", "TECHNICALLY_COMPLETED"].includes(ticket.operational_status));
  const poleCounts = new Map<string, number>();
  const regionCounts = new Map<string, number>();
  const scopedTickets = input.tickets.filter((ticket) =>
    ticket.operational_status !== "CANCELLED" && inPeriod(ticket.opened_at));
  const openParents = new Map(activeTickets.filter((ticket) => inPeriod(ticket.opened_at))
    .map((ticket) => [ticket.id, ticket]));
  const serviceCounts = new Map<string, Rank & {
    key: string; service_id: string | null; service_code: string | null; service_name: string | null;
  }>();
  const counted = new Set<string>();
  // Same terminal states as sync_cancelled_ticket_orders.
  const terminal = new Set(["COMPLETED", "VALIDATED", "CANCELLED"]);
  for (const order of input.orders ?? []) {
    const ticket = openParents.get(order.ticket_id);
    if (!ticket || ticket.organization_id !== order.organization_id ||
        terminal.has(order.status) || counted.has(order.id)) continue;
    counted.add(order.id);
    const id = ticket.service_offering_id ?? null;
    const offering = ticket.offering?.id === id ? ticket.offering : null;
    const code = offering?.code?.trim() || ticket.service_type_code?.trim() || null;
    const name = offering?.name?.trim() || null;
    const key = JSON.stringify([ticket.organization_id, id, id ? null : ticket.category_code, id ? null : code]);
    const row = serviceCounts.get(key) ?? {
      key, service_id: id, service_code: code, service_name: name,
      label: name || "Serviço não identificado", value: 0,
      detail: code ? "Código " + code : undefined,
    };
    row.value++;
    serviceCounts.set(key, row);
  }
  const topServices = [...serviceCounts.values()].sort((a, b) =>
    b.value - a.value || a.label.localeCompare(b.label, "pt-BR") || a.key.localeCompare(b.key)
  ).slice(0, 5);
  const technicianCounts = new Map<string, number>();
  for (const ticket of input.tickets.filter((item) => inPeriod(item.opened_at) && !excludedStatuses.has(item.operational_status))) {
    const location = locationById.get(dashboardTicketLocationId(ticket));
    const pole = location?.name?.trim() || "Polo não informado";
    poleCounts.set(pole, (poleCounts.get(pole) ?? 0) + 1);
    const region = (location?.region_id && regionById.get(location.region_id)?.name) || "Região não informada";
    regionCounts.set(region, (regionCounts.get(region) ?? 0) + 1);
    const technician = ticket.assigned_technician_id ? technicianById.get(ticket.assigned_technician_id)?.full_name : null;
    const technicianLabel = technician || "Técnico não informado";
    if (closedTicketIds.has(ticket.id)) technicianCounts.set(technicianLabel, (technicianCounts.get(technicianLabel) ?? 0) + 1);
  }
  const materialCounts = new Map<string, number>();
  for (const material of input.materials) {
    const ticket = ticketById.get(material.ticket_id);
    if (ticket && closedTicketIds.has(ticket.id)) materialCounts.set(material.material_name || "Material não informado", (materialCounts.get(material.material_name || "Material não informado") ?? 0) + Number(material.quantity || 0));
  }
  const travel = input.travel.filter((item) => closedTicketIds.has(item.ticket_id) && item.one_way_km != null);
  const averageKm = travel.length ? travel.reduce((sum, item) => sum + Number(item.one_way_km || 0), 0) / travel.length : null;
  return {
    kpis: { closedTickets: closedTickets.length, backlog: activeTickets.length, unproductiveVisits: null as number | null, averageKm, averageKmCount: travel.length },
    charts: { topPoles: ranked(poleCounts), topRegions: ranked(regionCounts), topServices, topMaterials: ranked(materialCounts), closedByTechnician: ranked(technicianCounts) },
    metadata: { recordsConsidered: scopedTickets.length, closedRecordsConsidered: closedTickets.length, rankingTotals: { topPoles: poleCounts.size, topRegions: regionCounts.size, topServices: serviceCounts.size, topMaterials: materialCounts.size, closedByTechnician: technicianCounts.size } },
  };
}
