"use client";

import Link from "next/link";

type Order = { id: string; ticket_id: string; order_number: string; status: string; technician_id: string | null; scheduled_at: string | null };
type Ticket = { id: string; ticket_number: string; title: string };
type Technician = { id: string; full_name: string };

export function ScheduledOrderManagement({ orders, tickets, technicians }: { orders: Order[]; tickets: Ticket[]; technicians: Technician[] }) {
  const ticketsById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const techniciansById = new Map(technicians.map((technician) => [technician.id, technician.full_name]));
  if (!orders.length) return null;
  return <section aria-label="Gestão rápida das visitas" className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Gestão rápida das visitas</h2><p className="text-sm text-slate-500">Edite, reagende ou consulte o histórico sem sair do contexto operacional.</p></div><Link href="/portal/service-orders" className="text-sm font-semibold text-[#0b4a64] hover:underline">Abrir fila completa</Link></div>
    <div className="mt-3 divide-y divide-slate-100">{orders.slice(0, 30).map((order) => { const ticket = ticketsById.get(order.ticket_id); const detail = `/portal/tickets/${order.ticket_id}?orderId=${encodeURIComponent(order.id)}&from=field-service`; return <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div className="min-w-0"><Link href={detail} className="font-semibold text-[#0b4a64] hover:underline">{order.order_number}</Link><p className="truncate text-slate-700">{ticket?.title ?? "Atendimento"}</p><p className="text-xs text-slate-500">Técnico: {techniciansById.get(order.technician_id ?? "") ?? "Não atribuído"} · {order.scheduled_at ? new Date(order.scheduled_at).toLocaleString("pt-BR") : "Sem agenda"}</p></div><div className="flex flex-wrap gap-2"><Link href={detail} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-[#0b4a64] hover:bg-slate-50">Abrir OS</Link><Link href={`/portal/service-orders?orderId=${encodeURIComponent(order.id)}&action=redispatch`} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Alterar técnico / reagendar</Link><Link href={`${detail}&history=1`} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Histórico</Link></div></article>; })}</div>
  </section>;
}
