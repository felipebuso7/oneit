import { requireUser } from "@/lib/auth/current-user";
import { dashboardTicketLocationId, operationalDashboardMetrics, type OperationalTicket } from "@/domain/dashboard/operational";
import { OneitEmptyState, OneitMetricCard, OneitPageHeader, OneitSection } from "@/components/oneit";
import { FilterForm as CompactFilterForm } from "./filter-form";

type Params = { competency?: string; from?: string; to?: string; locationId?: string; regionId?: string; customerId?: string; technicianId?: string; status?: string };
const validDate = (value: string | undefined) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
function monthBounds(value: string | undefined) { if (!value || !/^\d{4}-\d{2}$/.test(value)) return null; const [year, month] = value.split("-").map(Number); return { from: `${value}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) }; }

function RankList({ title, description, rows, total }: { title: string; description: string; rows: Array<{ key?: string; detail?: string; label: string; value: number }>; total: number }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return <OneitSection title={title} description={description}>{rows.length ? <><div className="space-y-3">{rows.map((row) => <div key={row.key ?? row.label}><div className="flex justify-between gap-3 text-sm"><span title={row.detail ?? row.label} className="min-w-0 [overflow-wrap:anywhere] text-slate-700">{row.label}</span><strong className="font-semibold tabular-nums text-slate-900">{row.value}</strong></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-[#0b4b78]" style={{ width: `${(row.value / max) * 100}%` }} /></div></div>)}</div>{total > 5 ? <p className="mt-3 text-xs text-slate-500">Exibindo os 5 principais</p> : null}</> : <OneitEmptyState title="Nenhum registro neste recorte" />}</OneitSection>;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { supabase, user } = await requireUser();
  const { data: roles, error: roleError } = await supabase.from("user_roles").select("organization_id").eq("user_id", user.id).in("role", ["MANAGER", "DISPATCHER", "ORG_ADMIN", "SUPER_ADMIN"]);
  if (roleError) throw new Error("Não foi possível validar a permissão do painel.");
  const organizationIds = [...new Set((roles ?? []).map((role) => role.organization_id))];
  if (!organizationIds.length) return <section className="p-8"><h1 className="text-2xl font-semibold">Dashboard</h1><p className="mt-3 text-slate-600">Seu perfil não possui acesso ao dashboard operacional.</p></section>;
  const [ticketResult, locationsResult, regionsResult, techniciansResult, customersResult, accessResult, locationScopeResult] = await Promise.all([
    supabase.from("tickets").select("id,organization_id,location_id,requester_collaborator_id,customer_id,service_offering_id,offering:service_offerings(id,name,code),service_type_code,category_code,assigned_technician_id,operational_status,administrative_status,opened_at,updated_at").in("organization_id", organizationIds).neq("operational_status", "CANCELLED").order("updated_at", { ascending: false }).limit(2000),
    supabase.from("customer_locations").select("id,name,region_id").in("organization_id", organizationIds).eq("active", true).order("name"),
    supabase.from("regions").select("id,name").in("organization_id", organizationIds).eq("active", true).order("name"),
    supabase.from("technicians").select("id,full_name,user_id,organization_id").in("organization_id", organizationIds).eq("active", true).order("full_name"),
    supabase.from("customers").select("id,name").in("organization_id", organizationIds).eq("active", true).order("name"),
    supabase.from("user_module_access").select("organization_id,module_key,enabled,visibility_scope").eq("user_id", user.id).in("organization_id", organizationIds).in("module_key", ["OPERATION", "FIELD_SERVICE"]),
    supabase.from("user_location_access_scopes").select("organization_id,location_id").eq("user_id", user.id).in("organization_id", organizationIds),
  ]);
  if (ticketResult.error || locationsResult.error || regionsResult.error || techniciansResult.error || customersResult.error || accessResult.error || locationScopeResult.error) throw new Error("Não foi possível carregar os dados do dashboard.");
  const { data: tickets } = ticketResult;
  const { data: locations } = locationsResult;
  const { data: regions } = regionsResult;
  const { data: technicians } = techniciansResult;
  const { data: customers } = customersResult;
  const sourceTicketRows = (tickets ?? []).map(({ offering, ...ticket }) => ({
    ...ticket,
    offering: Array.isArray(offering) ? offering[0] ?? null : offering,
  })) as Array<OperationalTicket & { organization_id: string; customer_id: string; requester_collaborator_id: string | null }>;
  const requesterIds = [...new Set(sourceTicketRows.map((ticket) => ticket.requester_collaborator_id).filter((id): id is string => Boolean(id)))];
  const requesterLocationsResult = requesterIds.length
    ? await supabase.from("collaborators").select("id,organization_id,location_id").in("organization_id", organizationIds).in("id", requesterIds)
    : { data: [], error: null };
  if (requesterLocationsResult.error) throw new Error("Não foi possível carregar os polos atuais dos solicitantes.");
  const requesterLocationByOrganizationAndId = new Map((requesterLocationsResult.data ?? []).map((requester) => [`${requester.organization_id}:${requester.id}`, requester.location_id]));
  const ticketsWithRequesterLocation = sourceTicketRows.map((ticket) => ({
    ...ticket,
    current_requester_location_id: ticket.requester_collaborator_id
      ? requesterLocationByOrganizationAndId.get(`${ticket.organization_id}:${ticket.requester_collaborator_id}`) ?? null
      : null,
  }));
  const invalidPeriod = Boolean(params.from || params.to) && (!validDate(params.from) || !validDate(params.to) || Date.parse(`${params.from}T00:00:00Z`) > Date.parse(`${params.to}T00:00:00Z`));
  const accessByOrganization = new Map<string, { enabled: boolean; scope: string; module: string }>();
  for (const access of accessResult.data ?? []) {
    if (!access.enabled) continue;
    const current = accessByOrganization.get(access.organization_id);
    const restrictive = access.visibility_scope !== "ALL_LOCATIONS";
    if (!current || (restrictive && current.scope === "ALL_LOCATIONS") || access.module_key === "FIELD_SERVICE") {
      accessByOrganization.set(access.organization_id, { enabled: true, scope: access.visibility_scope, module: access.module_key });
    }
  }
  const scopedLocations = new Map<string, Set<string>>();
  for (const scope of locationScopeResult.data ?? []) {
    const locations = scopedLocations.get(scope.organization_id) ?? new Set<string>();
    locations.add(scope.location_id);
    scopedLocations.set(scope.organization_id, locations);
  }
  const technicianRows = (technicians ?? []) as Array<{ id: string; full_name: string; user_id: string | null; organization_id: string }>;
  const ownTechnicianIds = new Set(technicianRows.filter((item) => item.user_id === user.id).map((item) => item.id));
  const ticketRows = ticketsWithRequesterLocation.filter((ticket) => {
    const access = accessByOrganization.get(ticket.organization_id);
    if (!access || access.scope === "ALL_LOCATIONS") return true;
    if (access.scope === "SELECTED_LOCATIONS") return scopedLocations.get(ticket.organization_id)?.has(dashboardTicketLocationId(ticket)) ?? false;
    if (access.scope === "OWN_ASSIGNMENTS") return ticket.assigned_technician_id !== null && ownTechnicianIds.has(ticket.assigned_technician_id);
    // OWN_LEVEL has no persisted hierarchy relation in the current schema.
    // Fail closed rather than broadening access accidentally.
    return false;
  });
  const ticketIds = ticketRows.map((item) => item.id);
  const [historyResult, materialsResult, ordersResult] = await Promise.all([
    ticketIds.length ? supabase.from("ticket_status_history").select("ticket_id,created_at").in("ticket_id", ticketIds).eq("dimension", "ADMINISTRATIVE").eq("next_status", "CLOSED") : Promise.resolve({ data: [], error: null }),
    ticketIds.length ? supabase.from("ticket_materials").select("ticket_id,material_name,quantity").in("ticket_id", ticketIds) : Promise.resolve({ data: [], error: null }),
    ticketIds.length ? supabase.from("service_orders").select("id,ticket_id,organization_id,status").in("organization_id", organizationIds).in("ticket_id", ticketIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (historyResult.error || materialsResult.error || ordersResult.error) throw new Error("Não foi possível carregar as dimensões operacionais do dashboard.");
  const { data: history } = historyResult;
  const { data: materials } = materialsResult;
  const { data: orders } = ordersResult;
  const orderIds = (orders ?? []).map((item) => item.id);
  const travelResult = orderIds.length ? await supabase.from("service_order_travel_reviews").select("service_order_id,one_way_km,total_km").in("service_order_id", orderIds) : { data: [], error: null };
  if (travelResult.error) throw new Error("Não foi possível carregar as distâncias validadas do dashboard.");
  const { data: travel } = travelResult;
  const orderToTicket = new Map((orders ?? []).map((item) => [item.id, item.ticket_id]));
  const travelRows = (travel ?? []).map((item) => ({ ticket_id: orderToTicket.get(item.service_order_id) ?? "", one_way_km: item.one_way_km, total_km: item.total_km }));
  const locationById = new Map((locations ?? []).map((item) => [item.id, item]));
  const filtered = ticketRows.filter((ticket) => {
    const dashboardLocationId = dashboardTicketLocationId(ticket);
    return (!params.locationId || dashboardLocationId === params.locationId)
      && (!params.regionId || locationById.get(dashboardLocationId)?.region_id === params.regionId)
      && (!params.customerId || ticket.customer_id === params.customerId)
      && (!params.technicianId || ticket.assigned_technician_id === params.technicianId)
      && (!params.status || ticket.operational_status === params.status);
  });
  const bounds = params.from && params.to && validDate(params.from) && validDate(params.to) ? { from: params.from, to: params.to } : monthBounds(params.competency);
  const fromMs = bounds ? Date.parse(`${bounds.from}T00:00:00-03:00`) : null;
  const toMs = bounds ? Date.parse(`${bounds.to}T23:59:59.999-03:00`) : null;
  const metrics = operationalDashboardMetrics({ orders: orders ?? [], tickets: invalidPeriod ? [] : filtered, locations: locations ?? [], regions: regions ?? [], technicians: technicians ?? [], materials: materials ?? [], travel: travelRows, closedEvents: history ?? [], fromMs: invalidPeriod ? null : fromMs, toMs: invalidPeriod ? null : toMs });
  const periodText = bounds ? `${new Date(`${bounds.from}T00:00:00`).toLocaleDateString("pt-BR")} a ${new Date(`${bounds.to}T00:00:00`).toLocaleDateString("pt-BR")}` : "todo o histórico visível";
  const kpis = [["Chamados fechados", metrics.kpis.closedTickets, "No período"], ["Backlog atual", metrics.kpis.backlog, "Estado atual"], ["KM médio dos atendimentos", metrics.kpis.averageKm == null ? "—" : `${metrics.kpis.averageKm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`, metrics.kpis.averageKm == null ? "Sem distância validada" : `${metrics.kpis.averageKmCount} atendimento(s) considerados`], ["Visitas improdutivas", "—", "Indicador indisponível: não há status oficial persistido"]] as const;
  return <section className="mx-auto max-w-7xl p-5 sm:p-8"><OneitPageHeader eyebrow="Gestão" title="Dashboard operacional" description={`${periodText}`} /><CompactFilterForm params={params} customers={customers ?? []} technicians={technicians ?? []} locations={locations ?? []} regions={regions ?? []} />{invalidPeriod ? <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Período inválido: informe datas no formato correto e certifique-se de que a data inicial não seja posterior à final.</p> : null}<section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{kpis.map(([title, value, note], index) => <OneitMetricCard key={title} label={title} value={value} hint={note} tone={index === 0 ? "info" : "default"} />)}</section><div className="mt-6 grid gap-5 lg:grid-cols-2"><RankList title="Polos com mais solicitações" description="Polo atual do solicitante em chamados não encerrados; chamados encerrados preservam o local histórico." rows={metrics.charts.topPoles} total={metrics.metadata.rankingTotals.topPoles} /><RankList title="Regiões com mais solicitações" description="Região vinculada ao polo efetivo do chamado; chamados encerrados preservam a região histórica." rows={metrics.charts.topRegions} total={metrics.metadata.rankingTotals.topRegions} /><RankList title="Serviços mais requisitados" description="Serviços mais solicitados pelos usuários." rows={metrics.charts.topServices} total={metrics.metadata.rankingTotals.topServices} /><RankList title="Chamados fechados por técnico" description="Técnico realmente vinculado ao chamado fechado." rows={metrics.charts.closedByTechnician} total={metrics.metadata.rankingTotals.closedByTechnician} /><RankList title="Materiais mais utilizados" description="Quantidade registrada em atendimentos fechados." rows={metrics.charts.topMaterials} total={metrics.metadata.rankingTotals.topMaterials} /></div><OneitSection className="mt-6" title="Escopo do cálculo" description="Chamados não cancelados abertos no período filtrado. O ranking de serviços conta OS em aberto."><dl className="grid gap-4 text-sm sm:grid-cols-3"><div><dt className="text-slate-500">Registros considerados</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{metrics.metadata.recordsConsidered}</dd></div><div><dt className="text-slate-500">Fechamentos identificados</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{metrics.metadata.closedRecordsConsidered}</dd></div><div><dt className="text-slate-500">Fonte temporal</dt><dd className="mt-1 font-medium text-slate-900">Abertura e histórico administrativo</dd></div></dl></OneitSection></section>;
}
