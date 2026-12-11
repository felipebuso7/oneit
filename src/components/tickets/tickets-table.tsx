"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { reviewHref } from "@/lib/field-service/review-navigation";
import type { TicketActionState } from "@/lib/field-service/ticket-progress";
import { OneitStatusBadge } from "@/components/oneit-status-badge";
import { cancelTicket } from "@/app/(portal)/portal/tickets/actions";
import { canOfferTicketCancellation } from "@/lib/tickets/queue-permissions";

type Ticket = { can_manage: boolean; can_view_rto: boolean; is_master: boolean; action_state: TicketActionState; id: string; ticket_number: string; servicenow_number: string | null; servicenow_opened_at: string | null; requester_name: string | null; customer_name: string; location_name: string; location_region?: string | null; technician_name: string | null; scheduled_at: string | null; title: string; operational_status: string; administrative_status: string; category_code: string | null; service_type_code: string | null; version: number };
const labels: Record<string, string> = { NEW: "Novo", TRIAGE: "Em triagem", AWAITING_SCHEDULING: "Aguardando despacho", SCHEDULED: "Agendado", ASSIGNED: "Atribuído", TECHNICALLY_COMPLETED: "Concluído tecnicamente", CANCELLED: "Cancelado" };
// O servidor ainda valida o papel do usuário. A fila não deve esconder a ação
// de limpeza: o Administrador Master pode cancelar também OS já iniciadas.
function statusFor(ticket: Ticket) { if (ticket.administrative_status === "CLOSED") return { label: "Encerrado", tone: "neutral" as const }; if (ticket.action_state.state === "VALIDATE_OS") return { label: "Aguardando validação", tone: "warning" as const }; if (ticket.action_state.state === "GENERATE_RTO") return { label: "RTO pendente", tone: "warning" as const }; if (ticket.action_state.state === "CLOSE_TICKET") return { label: "Aguardando encerramento", tone: "warning" as const }; return { label: labels[ticket.operational_status] ?? "Aberto", tone: "success" as const }; }
export function TicketsTable({ tickets }: { tickets: Ticket[] }) { const [search, setSearch] = useState(""); const [status, setStatus] = useState("ALL"); const [selectedId, setSelectedId] = useState<string | null>(null); const visible = useMemo(() => tickets.filter((ticket) => { const text = `${ticket.ticket_number} ${ticket.servicenow_number ?? ""} ${ticket.title} ${ticket.requester_name ?? ""} ${ticket.customer_name} ${ticket.location_name}`.toLocaleLowerCase("pt-BR"); return text.includes(search.toLocaleLowerCase("pt-BR")) && (status === "ALL" || statusFor(ticket).label === status); }), [tickets, search, status]); const selected = selectedId ? visible.find((ticket) => ticket.id === selectedId) ?? null : null; const canDelete = selected ? canOfferTicketCancellation(selected) : false; return <section className="ticket-queue oneit-card mt-6 overflow-hidden" aria-label="Fila de chamados"><div className="border-b border-[var(--oneit-line)] p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold text-slate-900">Fila de chamados</h2></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{visible.length} de {tickets.length}</span></div><div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]"><input aria-label="Pesquisar chamados" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar chamado, ServiceNow, solicitante ou polo" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /><select aria-label="Filtrar situação" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="ALL">Todas as situações</option><option value="Novo">Novos</option><option value="Agendado">Agendados</option><option value="Atribuído">Atribuídos</option><option value="Aguardando validação">Aguardando validação</option><option value="Encerrado">Encerrados</option></select></div>{selected && <div role="region" aria-label="Ações do chamado selecionado" className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3"><span className="mr-1 text-xs font-semibold text-slate-700">{selected.ticket_number}</span><OneitStatusBadge tone={statusFor(selected).tone}>{statusFor(selected).label}</OneitStatusBadge>{selected.can_manage && ["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED"].includes(selected.operational_status) ? <a href={`/portal/tickets/${selected.id}/edit`} className="rounded-md bg-white px-3 py-2 text-xs font-semibold text-sky-800 ring-1 ring-slate-300 hover:bg-sky-50">Editar chamado</a> : null}{selected && canDelete ? <form className="order-last w-full border-t border-slate-200 pt-2 sm:ml-auto sm:w-auto sm:border-0 sm:pt-0" action={cancelTicket} onSubmit={(event) => { if (!window.confirm(`Cancelar ${selected.ticket_number} e retirar da fila? Ordens de serviço vinculadas também serão canceladas. A ação será registrada no histórico.`)) event.preventDefault(); }}><input type="hidden" name="ticketId" value={selected.id} /><input type="hidden" name="version" value={selected.version} /><input type="hidden" name="reason" value="Cancelado pelo gestor a partir da fila de chamados" /><CancelTicketButton /></form> : null}{selected ? <button type="button" onClick={() => setSelectedId(null)} className="rounded-md px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white">Limpar seleção</button> : null}</div>}</div><div className="ticket-queue-cards divide-y divide-slate-200">{visible.map((ticket) => <TicketQueueCard key={ticket.id} ticket={ticket} selected={selectedId === ticket.id} onSelect={() => setSelectedId(ticket.id)} />)}{!visible.length ? <p className="p-8 text-center text-sm text-slate-500">Nenhum chamado corresponde aos filtros atuais.</p> : null}</div><div className="ticket-queue-desktop"><table data-oneit-data-table className="ticket-queue-table w-full text-left">
      <colgroup>
        <col className="ticket-queue-select" />
        <col className="ticket-queue-status" />
        <col className="ticket-queue-reference" />
        <col className="ticket-queue-requester" />
        <col />
        <col className="ticket-queue-technician" />
        <col className="ticket-queue-visit" />
        <col className="ticket-queue-action" />
      </colgroup>
      <thead className="bg-slate-50 text-xs font-semibold text-slate-600"><tr><th><span className="sr-only">Selecionar</span></th><th>Situação</th><th>Chamado</th><th>Solicitante e polo</th><th>Serviço</th><th>Técnico</th><th>Visita</th><th>Ação</th></tr></thead><tbody>{visible.map((ticket) => <TicketQueueRow key={ticket.id} ticket={ticket} selected={selectedId === ticket.id} onSelect={() => setSelectedId(ticket.id)} />)}{!visible.length ? <tr><td colSpan={8} className="p-8 text-center text-sm text-slate-500">Nenhum chamado corresponde aos filtros atuais.</td></tr> : null}</tbody></table></div></section>; }

function CancelTicketButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} aria-busy={pending} className="oneit-button oneit-button--danger">
    {pending ? "Cancelando chamado…" : "Excluir chamado"}
  </button>;
}

function TicketReference({ ticket }: { ticket: Ticket }) {
  return <div className="min-w-0 space-y-1">
    <Link className="block break-words font-semibold text-sky-800 hover:underline" href={`/portal/tickets/${ticket.id}`}>{ticket.ticket_number}</Link>
    <p className="break-words text-xs text-slate-700">ServiceNow: {ticket.servicenow_number ?? "não informado"}</p>
    <p className="text-xs tabular-nums text-slate-600">{openingLabel(ticket.servicenow_opened_at)}</p>
  </div>;
}

function TicketRequester({ ticket }: { ticket: Ticket }) {
  return <div className="space-y-1 break-words text-xs text-slate-600">
    <p className="text-sm font-semibold text-slate-900">{ticket.requester_name ?? "Solicitante não identificado"}</p>
    <p>Empresa: {ticket.customer_name}</p>
    <p className="text-slate-700">Polo: {ticket.location_name}</p>
    {ticket.location_region && <p>{ticket.location_region}</p>}
  </div>;
}

function TicketService({ ticket }: { ticket: Ticket }) {
  const service = [ticket.category_code, ticket.service_type_code].filter(Boolean).join(" / ");
  return <div className="space-y-1 break-words">
    <Link href={`/portal/tickets/${ticket.id}`} title={ticket.title} className="line-clamp-2 font-semibold text-slate-900 hover:underline">{ticket.title}</Link>
    <p className="text-xs text-slate-600">{service || "Serviço não classificado"}</p>
  </div>;
}

function TicketVisit({ ticket }: { ticket: Ticket }) {
  const schedulingStatus = ticket.operational_status === "RESCHEDULED" ? "Reagendada"
    : ticket.operational_status === "AWAITING_SCHEDULING" ? "Aguardando agendamento"
      : ticket.scheduled_at && ticket.operational_status === "SCHEDULED" ? "Agendada" : null;
  return <div className="space-y-1">
    <p className="tabular-nums text-slate-800">{formatVisit(ticket.scheduled_at)}</p>
    {schedulingStatus && <p className="text-xs text-slate-600">{schedulingStatus}</p>}
  </div>;
}

function TicketQueueRow({ ticket, selected, onSelect }: { ticket: Ticket; selected: boolean; onSelect: () => void }) {
  const current = statusFor(ticket);
  return <tr className={`border-t align-top ${selected ? "bg-sky-50" : "hover:bg-slate-50"}`}>
    <td><input aria-label={`Selecionar ${ticket.ticket_number}`} type="radio" name="selected-ticket" checked={selected} onChange={onSelect} /></td>
    <td><OneitStatusBadge tone={current.tone}>{current.label}</OneitStatusBadge></td>
    <td><TicketReference ticket={ticket} /></td>
    <td><TicketRequester ticket={ticket} /></td>
    <td><TicketService ticket={ticket} /></td>
    <td className="text-slate-700">{ticket.technician_name ?? "Sem técnico"}</td>
    <td><TicketVisit ticket={ticket} /></td>
    <td><TicketActions ticket={ticket} /></td>
  </tr>;
}

function TicketQueueCard({ ticket, selected, onSelect }: { ticket: Ticket; selected: boolean; onSelect: () => void }) {
  const current = statusFor(ticket);
  return <article className={`space-y-3 p-4 ${selected ? "bg-sky-50" : ""}`}>
    <div className="flex flex-wrap items-start gap-3">
      <input aria-label={`Selecionar ${ticket.ticket_number}`} type="radio" name="selected-ticket-mobile" checked={selected} onChange={onSelect} className="mt-1" />
      <div className="min-w-0 flex-1"><TicketReference ticket={ticket} /></div>
      <OneitStatusBadge tone={current.tone}>{current.label}</OneitStatusBadge>
    </div>
    <TicketService ticket={ticket} />
    <TicketRequester ticket={ticket} />
    <dl className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm">
      <div><dt className="text-xs text-slate-600">Técnico</dt><dd className="mt-1 break-words">{ticket.technician_name ?? "Sem técnico"}</dd></div>
      <div><dt className="text-xs text-slate-600">Visita</dt><dd className="mt-1"><TicketVisit ticket={ticket} /></dd></div>
    </dl>
    <TicketActions ticket={ticket} />
  </article>;
}

function TicketActions({ ticket }: { ticket: Ticket }) {
  const action = ticket.action_state;
  if (action.state === "VIEW_RTO" && action.reportId && ticket.can_view_rto) {
    return <a className="whitespace-nowrap font-semibold text-sky-800 hover:underline" href={`/api/field-service/rto?reportId=${encodeURIComponent(action.reportId)}&redirect=1`} target="_blank" rel="noreferrer">Ver RTO →</a>;
  }
  if (action.state === "DATA_INCONSISTENT") {
    const missingRto = action.code === "CLOSED_TICKET_RTO_NOT_FOUND";
    return <span className="text-xs text-amber-800" title={`Diagnóstico interno: ${action.code ?? "DATA_INCONSISTENT"}`}>{missingRto ? "Verificar RTO" : "Verificar dados"}</span>;
  }
  if (action.state === "VALIDATE_OS" || action.state === "GENERATE_RTO" || action.state === "CLOSE_TICKET") {
    return <Link className="whitespace-nowrap font-semibold text-sky-800 hover:underline" href={reviewHref(action.orderId)}>{action.state === "VALIDATE_OS" ? "Validar OS" : action.state === "GENERATE_RTO" ? "Gerar RTO" : "Encerrar chamado"} →</Link>;
  }
  if (action.state === "SCHEDULE_VISIT") return <Link className="whitespace-nowrap font-semibold text-sky-800 hover:underline" href={`/portal/field-service?ticket=${encodeURIComponent(ticket.id)}`}>Agendar visita →</Link>;
  if (action.state === "OPEN_TICKET") return <Link className="whitespace-nowrap font-semibold text-sky-800 hover:underline" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Acompanhar visita →</Link>;
  if (action.state === "VIEW_DETAILS") return <Link className="whitespace-nowrap font-semibold text-sky-800 hover:underline" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Ver chamado →</Link>;
  return null;
}

function openingLabel(value: string | null) {
  return value ? `Abertura: ${new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR")}` : "Abertura não informada";
}

function formatVisit(value: string | null) { return value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Sem agendamento"; }
