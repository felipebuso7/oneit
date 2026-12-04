import { requireUser } from "@/lib/auth/current-user";
import { operationalDashboardMetrics, type OperationalTicket } from "@/domain/dashboard/operational";
import { OneitEmptyState, OneitPageHeader, OneitSection } from "@/components/oneit";

type Params = { competency?: string; from?: string; to?: string; locationId?: string; regionId?: string; customerId?: string; technicianId?: string; status?: string };
const label = (value: string) => ({ NEW: "Nova", TRIAGE: "Triagem", AWAITING_SCHEDULING: "Aguardando agenda", SCHEDULED: "Agendada", ASSIGNED: "Atribuída", TRAVEL_STARTED: "Deslocamento", ON_SITE: "No local", WORK_STARTED: "Atendimento", IN_PROGRESS: "Em atendimento", TECHNICALLY_COMPLETED: "Concluída", CLOSED: "Fechada" } as Record<string, string>)[value] ?? value;
const validDate = (value: string | undefined) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
function monthBounds(value: string | undefined) { if (!value || !/^\d{4}-\d{2}$/.test(value)) return null; const [year, month] = value.split("-").map(Number); return { from: `${value}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) }; }
function queryString(params: Params) { const query = new URLSearchParams(); for (const [key, value] of Object.entries(params)) if (value) query.set(key, value); const encoded = query.toString(); return encoded ? `?${encoded}` : ""; }

function FilterForm({ params, customers, technicians, locations, regions }: { params: Params; customers: Array<{ id: string; name: string }>; technicians: Array<{ id: string; full_name: string }>; locations: Array<{ id: string; name: string }>; regions: Array<{ id: string; name: string }> }) {
  return <form method="get" className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
    <label className="text-sm font-medium text-slate-700">Competência<input type="month" name="competency" defaultValue={params.competency ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
    <label className="text-sm font-medium text-slate-700">Período inicial<input type="date" name="from" defaultValue={params.from ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
    <label className="text-sm font-medium text-slate-700">Período final<input type="date" name="to" defaultValue={params.to ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
    <label className="text-sm font-medium text-slate-700">Polo<select name="locationId" defaultValue={params.locationId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os polos</option>{locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label className="text-sm font-medium text-slate-700">Região<select name="regionId" defaultValue={params.regionId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as regiões</option>{regions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label className="text-sm font-medium text-slate-700">Empresa<select name="customerId" defaultValue={params.customerId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as empresas</option>{customers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label className="text-sm font-medium text-slate-700">Técnico<select name="technicianId" defaultValue={params.technicianId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os técnicos</option>{technicians.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
    <label className="text-sm font-medium text-slate-700">Status<select name="status" defaultValue={params.status ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os status</option>{["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED", "TRAVEL_STARTED", "ON_SITE", "IN_PROGRESS", "TECHNICALLY_COMPLETED"].map((item) => <option key={item} value={item}>{label(item)}</option>)}</select></label>
    <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4"><button className="oneit-button bg-[#0b4b78] text-white" type="submit">Aplicar filtros</button><a className="oneit-button border border-slate-300 bg-white text-slate-700" href="/portal">Limpar</a><a className="oneit-button border border-slate-300 bg-white text-slate-700" href={`/portal${queryString(params)}`}>Atualizar</a><p className="text-xs text-slate-500">Período personalizado prevalece sobre competência. A data usada nos gráficos é a abertura do chamado; fechamentos usam o evento administrativo.</p></div>
  </form>;
}

function RankList({ title, description, rows }: { title: string; description: string; rows: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return <OneitSection title={title} description={description}>{rows.length ? <div className="space-y-3">{rows.map((row) => <div key={row.label}><div className="flex justify-between gap-3 text-sm"><span className="truncate text-slate-700">{row.label}</span><strong className="tabular-nums text-slate-900">{row.value}</strong></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-[#0b4b78]" style={{ width: `${(row.value / max) * 100}%` }} /></div></div>)}</div> : <OneitEmptyState title="Sem dados para o filtro" description="Não há registros confiáveis nesta seleção." />}</OneitSection>;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { supabase, user } = await requireUser();
  const { data: roles, error: roleError } = await supabase.from("user_roles").select("organization_id").eq("user_id", user.id).in("role", ["MANAGER", "DISPATCHER", "ORG_ADMIN", "SUPER_ADMIN"]);
  if (roleError) throw new Error("Não foi possível validar a permissão do painel.");
  const organizationIds = [...new Set((roles ?? []).map((role) => role.organization_id))];
  if (!organizationIds.length) return <section className="p-8"><h1 className="text-2xl font-semibold">Dashboard</h1><p className="mt-3 text-slate-600">Seu perfil não possui acesso ao dashboard operacional.</p></section>;
  const [ticketResult, locationsResult, regionsResult, techniciansResult, customersResult, accessResult, locationScopeResult] = await Promise.all([
    supabase.from("tickets").select("id,organization_id,location_id,customer_id,service_type_code,category_code,assigned_technician_id,operational_status,administrative_status,opened_at,updated_at").in("organization_id", organizationIds).order("updated_at", { ascending: false }).limit(2000),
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
  const ticketRows = ((tickets ?? []) as Array<OperationalTicket & { organization_id: string; customer_id: string }>).filter((ticket) => {
    const access = accessByOrganization.get(ticket.organization_id);
    if (!access || access.scope === "ALL_LOCATIONS") return true;
    if (access.scope === "SELECTED_LOCATIONS") return scopedLocations.get(ticket.organization_id)?.has(ticket.location_id) ?? false;
    if (access.scope === "OWN_ASSIGNMENTS") return ticket.assigned_technician_id !== null && ownTechnicianIds.has(ticket.assigned_technician_id);
    // OWN_LEVEL has no persisted hierarchy relation in the current schema.
    // Fail closed rather than broadening access accidentally.
    return false;
  });
  const ticketIds = ticketRows.map((item) => item.id);
  const [historyResult, materialsResult, ordersResult] = await Promise.all([
    ticketIds.length ? supabase.from("ticket_status_history").select("ticket_id,created_at").in("ticket_id", ticketIds).eq("dimension", "ADMINISTRATIVE").eq("next_status", "CLOSED") : Promise.resolve({ data: [], error: null }),
    ticketIds.length ? supabase.from("ticket_materials").select("ticket_id,material_name,quantity").in("ticket_id", ticketIds) : Promise.resolve({ data: [], error: null }),
    ticketIds.length ? supabase.from("service_orders").select("id,ticket_id").in("ticket_id", ticketIds) : Promise.resolve({ data: [], error: null }),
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
  const filtered = ticketRows.filter((ticket) => (!params.locationId || ticket.location_id === params.locationId) && (!params.regionId || locationById.get(ticket.location_id)?.region_id === params.regionId) && (!params.customerId || ticket.customer_id === params.customerId) && (!params.technicianId || ticket.assigned_technician_id === params.technicianId) && (!params.status || ticket.operational_status === params.status));
  const bounds = params.from && params.to && validDate(params.from) && validDate(params.to) ? { from: params.from, to: params.to } : monthBounds(params.competency);
  const fromMs = bounds ? Date.parse(`${bounds.from}T00:00:00-03:00`) : null;
  const toMs = bounds ? Date.parse(`${bounds.to}T23:59:59.999-03:00`) : null;
  const metrics = operationalDashboardMetrics({ tickets: invalidPeriod ? [] : filtered, locations: locations ?? [], regions: regions ?? [], technicians: technicians ?? [], materials: materials ?? [], travel: travelRows, closedEvents: history ?? [], fromMs: invalidPeriod ? null : fromMs, toMs: invalidPeriod ? null : toMs });
  const periodText = bounds ? `${new Date(`${bounds.from}T00:00:00`).toLocaleDateString("pt-BR")} a ${new Date(`${bounds.to}T00:00:00`).toLocaleDateString("pt-BR")}` : "todo o histórico visível";
  const kpis = [["Chamados fechados", metrics.kpis.closedTickets, "No período"], ["Backlog atual", metrics.kpis.backlog, "Estado atual"], ["KM médio dos atendimentos", metrics.kpis.averageKm == null ? "—" : `${metrics.kpis.averageKm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`, metrics.kpis.averageKm == null ? "Sem distância validada" : `${metrics.kpis.averageKmCount} atendimento(s) considerados`], ["Visitas improdutivas", "—", "Indicador indisponível: não há status oficial persistido"]] as const;
  return <section className="mx-auto max-w-7xl p-5 sm:p-8"><OneitPageHeader eyebrow="Gestão" title="Dashboard operacional" description={`Indicadores calculados no servidor a partir dos registros autorizados · ${periodText}`} actions={<a className="oneit-button border border-slate-300 bg-white text-slate-700" href={`/portal${queryString(params)}`}>Atualizar dados</a>} /><FilterForm params={params} customers={customers ?? []} technicians={technicians ?? []} locations={locations ?? []} regions={regions ?? []} />{invalidPeriod ? <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Período inválido: informe datas no formato correto e certifique-se de que a data inicial não seja posterior à final.</p> : null}<section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{kpis.map(([title, value, note]) => <article key={title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-600">{title}</p><p className="mt-2 text-3xl font-semibold tabular-nums text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></article>)}</section><div className="mt-6 grid gap-5 lg:grid-cols-2"><RankList title="Polos com mais solicitações" description="Chamados abertos dentro do filtro, agrupados pelo polo mestre." rows={metrics.charts.topPoles} /><RankList title="Regiões com mais solicitações" description="Região vinculada ao polo; não é inferida pelo endereço." rows={metrics.charts.topRegions} /><RankList title="Serviços mais requisitados" description="Código de serviço ou categoria persistida no chamado." rows={metrics.charts.topServices} /><RankList title="Chamados fechados por técnico" description="Técnico realmente vinculado ao chamado fechado." rows={metrics.charts.closedByTechnician} /><RankList title="Materiais mais utilizados" description="Quantidade registrada em atendimentos fechados." rows={metrics.charts.topMaterials} /></div><OneitSection className="mt-6" title="Escopo do cálculo" description="O dashboard não inventa indicadores quando não existe uma fonte oficial persistida."><dl className="grid gap-4 text-sm sm:grid-cols-3"><div><dt className="text-slate-500">Registros considerados</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{metrics.metadata.recordsConsidered}</dd></div><div><dt className="text-slate-500">Fechamentos identificados</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{metrics.metadata.closedRecordsConsidered}</dd></div><div><dt className="text-slate-500">Fonte temporal</dt><dd className="mt-1 font-medium text-slate-900">Abertura e histórico administrativo</dd></div></dl></OneitSection></section>;
}
