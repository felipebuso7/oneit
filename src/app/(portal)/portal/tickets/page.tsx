import { TicketCreateFlow } from "@/components/tickets/ticket-create-flow";
import { loadTicketActionStates } from "@/lib/field-service/ticket-progress-query";
import { TicketsTable } from "@/components/tickets/tickets-table";
import { requireUser } from "@/lib/auth/current-user";
import { listAvailableCustomers } from "@/lib/customers/queries";
import { listAvailableOrganizations } from "@/lib/organizations/queries";
import { OneitPageHeader } from "@/components/oneit";

type PageProps = { searchParams: Promise<{ message?: string }> };

export default async function TicketsPage({ searchParams }: PageProps) {
  const [{ supabase, user }, organizations, customers, { message }] = await Promise.all([requireUser(), listAvailableOrganizations(), listAvailableCustomers(), searchParams]);
  const organizationIds = organizations.map((item) => item.id);
  const { data: roles } = organizationIds.length
    ? await supabase.from("user_roles").select("organization_id, role").eq("user_id", user.id).in("organization_id", organizationIds).in("role", ["SUPER_ADMIN", "ORG_ADMIN", "DISPATCHER", "MANAGER", "FINANCE"])
    : { data: [] };
  const managementOrganizations = new Set((roles ?? []).filter((role) => role.role !== "FINANCE").map((role) => role.organization_id));
  const masterOrganizations = new Set((roles ?? []).filter((role) => role.role === "SUPER_ADMIN").map((role) => role.organization_id));
  const scheduleOrganizations = new Set((roles ?? []).filter((role) => ["SUPER_ADMIN", "ORG_ADMIN", "DISPATCHER", "MANAGER"].includes(role.role)).map((role) => role.organization_id));
  const inspectReviewOrganizations = new Set((roles ?? []).filter((role) => ["SUPER_ADMIN", "ORG_ADMIN", "DISPATCHER", "MANAGER"].includes(role.role)).map((role) => role.organization_id));
  const validateOrganizations = new Set((roles ?? []).filter((role) => ["SUPER_ADMIN", "ORG_ADMIN", "MANAGER"].includes(role.role)).map((role) => role.organization_id));
  const rtoOrganizations = new Set((roles ?? []).filter((role) => ["SUPER_ADMIN", "ORG_ADMIN", "MANAGER", "FINANCE"].includes(role.role)).map((role) => role.organization_id));
  const [{ data: contracts }, { data: slaPolicies }, { data: locations }, { data: categories }, { data: collaborators }, { data: requesterEmails }, { data: departments }, ticketResult] = await Promise.all([
    organizationIds.length ? supabase.from("contracts").select("id, organization_id, customer_id, code, name").in("organization_id", organizationIds).eq("active", true).order("name") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("service_level_policies").select("id, organization_id, contract_id, priority, response_minutes, resolution_minutes, ola_minutes, name, duration_value, duration_unit").in("organization_id", organizationIds).eq("active", true).order("priority") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("customer_locations").select("id, organization_id, customer_id, name, street, street_number, complement, district, city, state_code, postal_code").in("organization_id", organizationIds).eq("active", true).order("name") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("service_categories").select("id, organization_id, name").in("organization_id", organizationIds).eq("active", true).order("name") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("collaborators").select("id, organization_id, customer_id, location_id, full_name").in("organization_id", organizationIds).eq("status", "ACTIVE").order("full_name") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("collaborator_email_aliases").select("collaborator_id,email").in("organization_id", organizationIds).eq("active", true).eq("is_primary", true) : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("organization_units").select("id, organization_id, customer_id, name, active").in("organization_id", organizationIds).eq("unit_type", "DEPARTMENT").eq("active", true).order("name") : Promise.resolve({ data: [] }),
    organizationIds.length ? supabase.from("tickets").select("id, organization_id, ticket_number, servicenow_number, servicenow_opened_at, customer_id, location_id, requester_collaborator_id, assigned_technician_id, scheduled_at, title, ticket_type, priority, operational_status, administrative_status, created_at, category_code, service_type_code, version").in("organization_id", organizationIds).neq("operational_status", "CANCELLED").order("created_at", { ascending: false }).limit(500) : Promise.resolve({ data: [], error: null }),
  ]);
  // Keep the operational queue available while an older production schema is
  // being upgraded. The optional ServiceNow opening-date column was added
  // later; if that one column is not present yet, retry the same tenant-scoped
  // query without it instead of presenting an empty/broken queue.
  let tickets = ticketResult.data;
  let ticketsError = ticketResult.error;
  if (ticketsError && organizationIds.length) {
    const fallback = await supabase.from("tickets").select("id, organization_id, ticket_number, servicenow_number, customer_id, location_id, requester_collaborator_id, assigned_technician_id, scheduled_at, title, ticket_type, priority, operational_status, administrative_status, created_at, category_code, service_type_code, version").in("organization_id", organizationIds).neq("operational_status", "CANCELLED").order("created_at", { ascending: false }).limit(500);
    tickets = (fallback.data ?? []).map((ticket) => ({ ...ticket, servicenow_opened_at: null }));
    ticketsError = fallback.error;
  }
  // O catálogo é hierárquico. Carregar os níveis inferiores sem restringir pelos
  // IDs do nível anterior permitia que opções de outra organização aparecessem
  // no formulário (e falhassem somente ao salvar). Cada seletor agora consome
  // exclusivamente a cadeia persistida que o usuário pode utilizar.
  const categoryIds = (categories ?? []).map((item) => item.id);
  const { data: subcategories } = categoryIds.length
    ? await supabase.from("service_subcategories").select("id, category_id, name").in("category_id", categoryIds).eq("active", true).order("name")
    : { data: [] };
  const subcategoryIds = (subcategories ?? []).map((item) => item.id);
  const { data: offerings } = subcategoryIds.length
    ? await supabase.from("service_offerings").select("id, subcategory_id, code, name").in("subcategory_id", subcategoryIds).eq("active", true).order("name")
    : { data: [] };
  const technicianIds = [...new Set((tickets ?? []).map((ticket) => ticket.assigned_technician_id).filter(Boolean))];
  const { data: technicians } = technicianIds.length ? await supabase.from("technicians").select("id,full_name").in("id", technicianIds) : { data: [] };
  const technicianById = new Map((technicians ?? []).map((technician) => [technician.id, technician.full_name]));
  const actionStateByTicket = await loadTicketActionStates(supabase, tickets ?? [], { canScheduleOrganizations: scheduleOrganizations, canInspectReviewOrganizations: inspectReviewOrganizations, canValidateOrganizations: validateOrganizations, canViewRtoOrganizations: rtoOrganizations });
  const ticketIds = (tickets ?? []).map((ticket) => ticket.id);
  const { data: serviceLevels } = ticketIds.length ? await supabase.from("ticket_service_levels").select("ticket_id,resolution_due_at").in("ticket_id", ticketIds) : { data: [] };
  const levelByTicketId = new Map((serviceLevels ?? []).map((level) => [level.ticket_id, level.resolution_due_at]));

  const requesterById = new Map((collaborators ?? []).map((requester) => [`${requester.organization_id}:${requester.id}`, requester.full_name]));
  const customerById = new Map(customers.map((customer) => [customer.id, customer.name]));
  const locationById = new Map((locations ?? []).map((location) => [location.id, location]));

  return <section className="oneit-page-shell mx-auto max-w-6xl p-5 sm:p-8"><div className="oneit-page-heading-row"><OneitPageHeader eyebrow="Operação" title="Chamados" description="Acompanhe a fila e abra solicitações pelo catálogo de serviços." /><TicketCreateFlow organizations={organizations} customers={customers} contracts={contracts ?? []} slaPolicies={slaPolicies ?? []} locations={locations ?? []} categories={categories ?? []} subcategories={subcategories ?? []} offerings={offerings ?? []} collaborators={collaborators ?? []} requesterEmails={requesterEmails ?? []} departments={departments ?? []} /></div>{message ? <p role="status" className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">{message}</p> : null}{ticketsError ? <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">A fila não pôde ser carregada pelo banco de dados. Nenhum chamado foi descartado; atualize a tela ou verifique sua organização e permissão.</p> : null}
    <div className="mt-4 flex justify-end"><a href="/api/tickets/export" className="oneit-btn oneit-btn--secondary">Exportar chamados encerrados (CSV)</a></div>
    <TicketsTable tickets={(tickets ?? []).map((ticket) => ({ ...ticket, requester_name: requesterById.get(`${ticket.organization_id}:${ticket.requester_collaborator_id}`) ?? null, can_manage: managementOrganizations.has(ticket.organization_id), can_view_rto: rtoOrganizations.has(ticket.organization_id), is_master: masterOrganizations.has(ticket.organization_id), technician_name: ticket.assigned_technician_id ? technicianById.get(ticket.assigned_technician_id) ?? "Técnico não encontrado" : null, action_state: actionStateByTicket.get(ticket.id) ?? { state: "ACTION_UNAVAILABLE" as const, code: "ACTION_STATE_NOT_LOADED" }, customer_name: customerById.get(ticket.customer_id) ?? "Cliente não identificado", location_region: [locationById.get(ticket.location_id)?.city, locationById.get(ticket.location_id)?.state_code].filter(Boolean).join(" · "), location_name: locationById.get(ticket.location_id)?.name ?? "Local não informado", resolution_due_at: levelByTicketId.get(ticket.id) ?? null }))} />
  </section>;
}
