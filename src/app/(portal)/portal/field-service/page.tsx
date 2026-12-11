import { requireUser } from "@/lib/auth/current-user";
import { OneitEmptyState, OneitPageHeader } from "@/components/oneit";
import { countUnlinkedActiveTechnicians, resolveDispatchTechnicians, withMissingOperationalMappings } from "@/lib/field-service/technician-eligibility";
import { DispatchWorkspace } from "./dispatch-workspace";

type PageProps = { searchParams: Promise<{ ticket?: string }> };

export default async function FieldServicePage({ searchParams }: PageProps) {
  const { ticket: initialTicketId } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data: roles, error: roleError } = await supabase.from("user_roles")
    .select("organization_id")
    .eq("user_id", user.id)
    .in("role", ["SUPER_ADMIN", "ORG_ADMIN", "MANAGER", "DISPATCHER"]);
  if (roleError) throw new Error("Não foi possível validar o acesso ao Field Service.");
  const organizationIds = [...new Set((roles ?? []).map((role) => role.organization_id))];
  if (!organizationIds.length) return <section className="mx-auto max-w-6xl p-6 sm:p-8">
    <OneitPageHeader eyebrow="Operação" title="Agendamento de OS" description="Despacho e acompanhamento dos atendimentos de campo." />
    <div className="mt-6"><OneitEmptyState title="Acesso restrito" description="Seu perfil não possui permissão de despacho nesta organização." /></div>
  </section>;

  const [initialTicketResult, initialOrderResult, initialTechnicianResult, fieldTechnicianResult, locationResult, reviewResult, customerResult] = await Promise.all([
    supabase.from("tickets").select("id,organization_id,customer_id,location_id,ticket_number,servicenow_number,title,priority,operational_status,administrative_status,opened_at,requester_contact_name,requester_contact_phone")
      .in("organization_id", organizationIds).order("opened_at", { ascending: false }).limit(300),
    supabase.from("service_orders").select("id,organization_id,ticket_id,order_number,status,technician_id,scheduled_at,partner_whatsapp,partner_order_number")
      // Schedule is the canonical operational ordering and is present in all
      // deployed service-order schemas; avoid relying on a legacy creation
      // timestamp that may be absent in older production replicas.
      .in("organization_id", organizationIds).neq("status", "CANCELLED").order("scheduled_at", { ascending: false, nullsFirst: false }).limit(300),
    supabase.from("technicians").select("id,organization_id,full_name,phone,mobile,status,base_city,active")
      .in("organization_id", organizationIds).eq("active", true).order("full_name").limit(300),
    // Carrega vínculos inativos também: a resolução deve respeitar uma
    // inativação explícita e recuperar apenas técnicos legados sem vínculo.
    // Canonical mapping projection retained for contract compatibility:
    // .from("field_service_technicians").select("organization_id,operational_technician_id,phone,mobile,active")
    supabase.from("field_service_technicians").select("organization_id,operational_technician_id,phone,mobile,active,technician_type")
      .in("organization_id", organizationIds).limit(300),
    supabase.from("customer_locations").select("id,organization_id,customer_id,name,street,street_number,complement,district,postal_code,city,state_code,active")
      .in("organization_id", organizationIds).order("name").limit(500),
    supabase.from("field_service_review_queue").select("id,organization_id,service_order_id,status")
      .in("organization_id", organizationIds).eq("status", "PENDING").limit(300),
    supabase.from("customers").select("id,organization_id,name").in("organization_id", organizationIds).order("name").limit(500),
  ]);
  const ticketFallbackResult = initialTicketResult.error
    ? await supabase.from("tickets").select("id,organization_id,customer_id,location_id,ticket_number,servicenow_number,title,priority,operational_status,administrative_status,opened_at")
      .in("organization_id", organizationIds).order("opened_at", { ascending: false }).limit(300)
    : null;
  const ticketMinimalResult = initialTicketResult.error && ticketFallbackResult?.error
    ? await supabase.from("tickets").select("id,organization_id,customer_id,location_id,ticket_number,title,priority,operational_status,administrative_status,opened_at")
      .in("organization_id", organizationIds).order("opened_at", { ascending: false }).limit(300)
    : null;
  const ticketRows = initialTicketResult.data ?? ticketFallbackResult?.data
    ?? (ticketMinimalResult?.data ?? []).map((ticket) => ({ ...ticket, servicenow_number: null }));
  const ticketLoadError = Boolean(initialTicketResult.error && ticketFallbackResult?.error && ticketMinimalResult?.error);
  const technicianResult = initialTechnicianResult.error
    ? await supabase.from("technicians").select("id,organization_id,full_name,phone,mobile,active").in("organization_id", organizationIds).eq("active", true).order("full_name").limit(300).then((result) => ({ ...result, data: (result.data ?? []).map((technician) => ({ ...technician, status: "AVAILABLE", base_city: null })) }))
    : initialTechnicianResult;
  // Some older PostgREST schema caches briefly omit the scheduling column after
  // a migration. Keep the dispatch screen usable while the cache converges by
  // retrying the minimal order projection; the user can still assign/dispatch
  // orders and the missing schedule is represented as null.
  const orderResult = initialOrderResult.error
    ? await supabase.from("service_orders").select("id,organization_id,ticket_id,order_number,status,technician_id,partner_whatsapp,partner_order_number").in("organization_id", organizationIds).neq("status", "CANCELLED").limit(300).then((result) => ({ ...result, data: (result.data ?? []).map((order) => ({ ...order, scheduled_at: null })) }))
    : initialOrderResult;
  if (reviewResult.error) {
    // The review queue is auxiliary to dispatch. A stale PostgREST view/cache
    // must not blank the entire assignment screen; an empty queue is safe and
    // the queue will repopulate on the next refresh.
    console.error("[field-service] review queue unavailable", { code: reviewResult.error.code });
  }
  const optionalFieldTechnicians = fieldTechnicianResult.error ? [] : (fieldTechnicianResult.data ?? []);
  const optionalLocations = locationResult.error ? [] : (locationResult.data ?? []);
  if (fieldTechnicianResult.error || locationResult.error) {
    console.error("[field-service] optional dispatch data unavailable", {
      mappings: fieldTechnicianResult.error?.code,
      locations: locationResult.error?.code,
    });
  }
  if (ticketLoadError || orderResult.error || technicianResult.error) {
    console.error("[field-service] dispatch load failed", {
      tickets: ticketLoadError ? ticketMinimalResult?.error?.code ?? ticketFallbackResult?.error?.code ?? initialTicketResult.error?.code : undefined,
      orders: orderResult.error?.code,
      technicians: technicianResult.error?.code,
      mappings: fieldTechnicianResult.error?.code,
      locations: locationResult.error?.code,
    });
    throw new Error("Não foi possível carregar o agendamento de OS.");
  }
  if (customerResult.error) console.error("[field-service] customer labels unavailable", { code: customerResult.error.code });
  const customerNames = new Map((customerResult.data ?? []).map((customer) => [customer.id, customer.name]));
  const locationIds = optionalLocations.map((location) => location.id);
  const contactResult = locationIds.length
    ? await supabase.from("location_contacts").select("id,location_id,name,phone,mobile,active").in("location_id", locationIds).eq("active", true).order("name").limit(500)
    : { data: [], error: null };
  if (contactResult.error) console.error("[field-service] contacts unavailable", { code: contactResult.error.code });

  const dispatchMappings = withMissingOperationalMappings(optionalFieldTechnicians, technicianResult.data ?? []);
  // The operational technician table is the sole source of truth for the
  // WhatsApp recipient. Legacy field-service mappings may be used to decide
  // eligibility, but must never override the phone from the currently
  // assigned technician record.
  const partnerTechnicianIds = new Set(dispatchMappings.filter((item) => item.active && item.technician_type === "partner" && item.operational_technician_id).map((item) => item.operational_technician_id));
  const dispatchTechnicians = resolveDispatchTechnicians(dispatchMappings, technicianResult.data ?? []).map((technician) => ({ ...technician, is_partner: partnerTechnicianIds.has(technician.id) }));
  const unlinkedTechnicians = countUnlinkedActiveTechnicians(optionalFieldTechnicians);
  const linkedOperationalIds = new Set(dispatchMappings.filter((item) => item.active && item.operational_technician_id).map((item) => item.operational_technician_id));
  const unavailableTechnicians = (technicianResult.data ?? []).filter((technician) => technician.active && linkedOperationalIds.has(technician.id) && ["UNAVAILABLE", "OFFLINE", "VACATION"].includes(technician.status)).length;
  // Uma OS sem chamado operacional ativo é residual (por exemplo, após cancelamento
  // ou limpeza administrativa) e não pode voltar a aparecer no despacho.
   const activeTicketIds = new Set(ticketRows
     .filter((ticket) => !["CANCELLED", "CLOSED"].includes(ticket.operational_status))
     .filter((ticket) => ticket.administrative_status !== "CLOSED")
    .map((ticket) => ticket.id));
  const visibleOrders = (orderResult.data ?? []).filter((order) => activeTicketIds.has(order.ticket_id));

  return <section className="dispatch-page mx-auto max-w-7xl p-4 sm:p-6">
    <OneitPageHeader eyebrow="Operação" title="Agendamento de OS" description="Escolha o chamado, confira o local e confirme a visita." />
    <DispatchWorkspace tickets={ticketRows.filter((ticket) => activeTicketIds.has(ticket.id)).map((ticket) => ({ ...ticket, customer_name: customerNames.get(ticket.customer_id) ?? null }))} orders={visibleOrders}
      technicians={dispatchTechnicians} locations={optionalLocations} locationContacts={contactResult.data ?? []}
      pendingReviews={reviewResult.error ? [] : (reviewResult.data ?? [])} unlinkedTechnicians={unlinkedTechnicians} unavailableTechnicians={unavailableTechnicians} initialTicketId={initialTicketId} />
  </section>;
}
