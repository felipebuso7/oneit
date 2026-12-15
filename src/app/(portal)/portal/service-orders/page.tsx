import { requireUser } from "@/lib/auth/current-user";
import { createServiceOrder, dispatchServiceOrder, redispatchServiceOrder } from "./actions";
import { OneitButton, OneitEmptyState, OneitPageHeader, OneitSection, OneitStatusBadge } from "@/components/oneit";

type PageProps = { searchParams: Promise<{ message?: string }> };
const statusLabels: Record<string, string> = { TRIAGE: "Aguardando despacho", ASSIGNED: "Atribuída", DISPATCHED: "Agendada", TRAVEL_STARTED: "Em deslocamento", TRAVELING: "Em deslocamento", ON_SITE: "No local", CHECKED_IN: "No local", IN_PROGRESS: "Em execução", IN_SERVICE: "Em execução", COMPLETED: "Concluída", CANCELLED: "Cancelada" };

export default async function ServiceOrdersPage({ searchParams }: PageProps) {
  const { supabase, user } = await requireUser();
  const { message } = await searchParams;
  const { data: roles } = await supabase.from("user_roles").select("organization_id").eq("user_id", user.id).in("role", ["SUPER_ADMIN", "ORG_ADMIN", "MANAGER", "DISPATCHER"]);
  const organizationIds = [...new Set((roles ?? []).map((role) => role.organization_id))];
  const [{ data: tickets }, { data: orders }, { data: technicians }] = await Promise.all([
    supabase.from("tickets").select("id,ticket_number,title,location_id,operational_status,administrative_status").in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(100),
    supabase.from("service_orders").select("id,order_number,status,scheduled_at,technician_id,ticket_id").in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(200),
    supabase.from("technicians").select("id,full_name").in("organization_id", organizationIds).eq("active", true).order("full_name").limit(200),
  ]);
  const locationIds = [...new Set((tickets ?? []).map((ticket) => ticket.location_id).filter((id): id is string => Boolean(id)))];
  const { data: locations } = locationIds.length
    ? await supabase.from("customer_locations").select("id,name,street,street_number,district,city,state_code").in("id", locationIds).limit(200)
    : { data: [] };
  const techniciansById = new Map((technicians ?? []).map((technician) => [technician.id, technician.full_name]));
  const ticketsById = new Map((tickets ?? []).map((ticket) => [ticket.id, ticket]));
  const locationsById = new Map((locations ?? []).map((location) => [location.id, location]));
  // A service order is operationally visible only while its source ticket is
  // active.  Historical orders may remain persisted after cancellation, but
  // they must not re-enter the dispatch queue or appear as scheduled work.
  const activeTicketIds = new Set((tickets ?? [])
    // Only tickets that can still participate in dispatch are eligible here.
    // Completed/validated tickets are historical even when their old OS row
    // still carries DISPATCHED in legacy data.
    .filter((ticket) => ["TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED", "RESCHEDULED"].includes(ticket.operational_status))
    .filter((ticket) => ticket.administrative_status !== "CLOSED")
    .map((ticket) => ticket.id));
  const visibleOrders = (orders ?? []).filter((order) =>
    order.status !== "CANCELLED" && activeTicketIds.has(order.ticket_id),
  );

  const statusTone = (status: string) => status === "COMPLETED" ? "success" as const : status === "IN_PROGRESS" ? "info" as const : status === "CANCELLED" ? "danger" as const : "neutral" as const;
  return <main className="mx-auto max-w-6xl [&_select]:min-w-0 [&_select]:max-w-full [overflow-wrap:anywhere] space-y-6 p-6 sm:p-8">
    <OneitPageHeader eyebrow="Field Service · Despacho" title="Ordens de serviço" description="Crie uma ordem a partir do chamado e despache para um técnico responsável." />
    {message && <p role="status" className="rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-900">{message}</p>}
    <form action={createServiceOrder} className="grid gap-4 rounded-xl border bg-white p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] [&>*]:min-w-0">
      <label className="grid gap-1 text-sm font-medium">Chamado<select name="ticketId" required className="rounded-lg border px-3 py-2 font-normal"><option value="">Selecione o chamado</option>{(tickets ?? []).map((ticket) => <option key={ticket.id} value={ticket.id}>{ticket.ticket_number} · {ticket.title}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium">Agenda inicial<input name="scheduledAt" type="datetime-local" className="rounded-lg border px-3 py-2 font-normal" /></label>
      <div className="flex items-end"><OneitButton type="submit" className="w-full">Criar OS</OneitButton></div>
    </form>
    <OneitSection title="Fila de ordens" description="O despacho e a agenda ficam registrados com rastreabilidade.">{visibleOrders.length === 0 ? <OneitEmptyState title="Nenhuma ordem de serviço ativa" description="Ordens canceladas ou vinculadas a chamados encerrados permanecem no histórico, mas não aparecem na fila operacional." /> : <div className="-mx-5 divide-y divide-slate-100">{visibleOrders.map((order) => { const ticket = ticketsById.get(order.ticket_id); const location = ticket?.location_id ? locationsById.get(ticket.location_id) : null; const detailHref = ticket ? `/portal/tickets/${ticket.id}?orderId=${encodeURIComponent(order.id)}&from=service-orders` : null; const address = location ? [location.street, location.street_number, location.district, location.city, location.state_code].filter(Boolean).join(", ") : "Localização não informada"; return <article key={order.id} className="px-5 py-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold text-[#0b4a64]">{detailHref ? <a href={detailHref} className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b4a64]">{order.order_number}</a> : order.order_number}</p><p className="mt-1 text-sm text-slate-600">{ticket ? ticket.ticket_number + " · " + ticket.title : "Chamado associado"}</p><p className="mt-1 text-sm text-slate-500" title={address}>Local: {address}</p></div><div className="text-right text-sm"><OneitStatusBadge tone={statusTone(order.status)}>{statusLabels[order.status] ?? order.status}</OneitStatusBadge><p className="mt-1 text-slate-500">{order.scheduled_at ? new Date(order.scheduled_at).toLocaleString("pt-BR") : "Sem agenda"}</p></div></div>{order.status === "TRIAGE" ? <form action={dispatchServiceOrder} className="mt-4 flex flex-wrap gap-2"><input type="hidden" name="orderId" value={order.id}/><select name="technicianId" required className="rounded-lg border px-3 py-2 text-sm"><option value="">Selecionar técnico</option>{(technicians ?? []).map((technician) => <option key={technician.id} value={technician.id}>{technician.full_name}</option>)}</select><input name="scheduledAt" type="datetime-local" className="rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg border border-[#0b4a64] px-3 py-2 text-sm font-semibold text-[#0b4a64]">Despachar</button></form> : <p className="mt-3 text-sm text-slate-500">Técnico: {order.technician_id ? techniciansById.get(order.technician_id) ?? "Não encontrado" : "Não atribuído"}</p>}</article>; })}</div>}</OneitSection>
    <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Alterar técnico e reagendar</h2><p className="mt-1 text-sm text-slate-500">Disponível somente antes do início do deslocamento, preservando check-in, evidências e histórico.</p><div className="mt-4 divide-y">{visibleOrders.filter((order) => order.status === "DISPATCHED").map((order) => <form key={order.id} action={redispatchServiceOrder} className="flex flex-wrap items-end gap-2 py-3"><input type="hidden" name="orderId" value={order.id}/><span className="w-32 text-sm font-semibold">{order.order_number}</span><select name="technicianId" required defaultValue={order.technician_id ?? ""} className="rounded-lg border px-3 py-2 text-sm"><option value="">Alterar técnico</option>{(technicians ?? []).map((technician) => <option key={technician.id} value={technician.id}>{technician.full_name}</option>)}</select><input name="scheduledAt" type="datetime-local" required defaultValue={order.scheduled_at ? new Date(order.scheduled_at).toISOString().slice(0,16) : ""} className="rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg border border-[#0b4a64] px-3 py-2 text-sm font-semibold text-[#0b4a64]">Salvar alteração</button></form>)}</div></section>
  </main>;
}
