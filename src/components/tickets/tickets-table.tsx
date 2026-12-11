"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { reviewHref } from "@/lib/field-service/review-navigation";
import type { TicketActionState } from "@/lib/field-service/ticket-progress";
import { OneitStatusBadge } from "@/components/oneit-status-badge";
import { cancelTicket } from "@/app/(portal)/portal/tickets/actions";
import { canOfferTicketCancellation } from "@/lib/tickets/queue-permissions";

type Ticket = {
  can_manage: boolean;
  can_view_rto: boolean;
  is_master: boolean;
  action_state: TicketActionState;
  id: string;
  ticket_number: string;
  servicenow_number: string | null;
  servicenow_opened_at: string | null;
  requester_name: string | null;
  customer_name: string;
  location_name: string;
  location_region?: string | null;
  technician_name: string | null;
  scheduled_at: string | null;
  title: string;
  operational_status: string;
  administrative_status: string;
  category_code: string | null;
  service_type_code: string | null;
  version: number;
};

const labels: Record<string, string> = {
  NEW: "Novo",
  TRIAGE: "Em triagem",
  AWAITING_SCHEDULING: "Aguardando despacho",
  SCHEDULED: "Agendado",
  ASSIGNED: "Atribuído",
  TECHNICALLY_COMPLETED: "Concluído tecnicamente",
  CANCELLED: "Cancelado",
};

function statusFor(ticket: Ticket) {
  if (ticket.administrative_status === "CLOSED") return { label: "Encerrado", tone: "neutral" as const, style: "closed" };
  if (ticket.action_state.state === "VALIDATE_OS") return { label: "Aguardando validação", tone: "warning" as const, style: "attention" };
  if (ticket.action_state.state === "GENERATE_RTO") return { label: "RTO pendente", tone: "warning" as const, style: "attention" };
  if (ticket.action_state.state === "CLOSE_TICKET") return { label: "Aguardando encerramento", tone: "warning" as const, style: "attention" };
  if (ticket.operational_status === "CANCELLED") return { label: labels.CANCELLED, tone: "danger" as const, style: "cancelled" };
  if (ticket.operational_status === "TECHNICALLY_COMPLETED") return { label: labels.TECHNICALLY_COMPLETED, tone: "success" as const, style: "completed" };
  if (ticket.operational_status === "SCHEDULED") return { label: labels.SCHEDULED, tone: "info" as const, style: "scheduled" };
  if (ticket.operational_status === "ASSIGNED") return { label: labels.ASSIGNED, tone: "info" as const, style: "assigned" };
  if (["TRIAGE", "AWAITING_SCHEDULING"].includes(ticket.operational_status)) return { label: labels[ticket.operational_status], tone: "warning" as const, style: "attention" };
  return { label: labels[ticket.operational_status] ?? "Aberto", tone: "neutral" as const, style: "new" };
}

export function TicketsTable({ tickets }: { tickets: Ticket[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = useMemo(() => tickets.filter((ticket) => {
    const text = `${ticket.ticket_number} ${ticket.servicenow_number ?? ""} ${ticket.title} ${ticket.requester_name ?? ""} ${ticket.customer_name} ${ticket.location_name}`.toLocaleLowerCase("pt-BR");
    return text.includes(search.toLocaleLowerCase("pt-BR")) && (status === "ALL" || statusFor(ticket).label === status);
  }), [tickets, search, status]);
  const selected = selectedId ? visible.find((ticket) => ticket.id === selectedId) ?? null : null;
  const canCancel = selected ? canOfferTicketCancellation(selected) : false;

  return (
    <section className="ticket-queue oneit-card mt-6 overflow-hidden" aria-label="Fila de chamados">
      <div className="border-b border-[var(--oneit-line)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Fila de chamados</h2>
          <span className="ticket-queue__count" aria-live="polite">
            {visible.length} de {tickets.length}
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
          <input
            aria-label="Pesquisar chamados"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Pesquisar chamado, ServiceNow, solicitante ou polo"
            className="oneit-control ticket-queue__search"
          />
          <select
            aria-label="Filtrar situação"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="oneit-control ticket-queue__filter"
          >
            <option value="ALL">Todas as situações</option>
            <option value="Novo">Novos</option>
            <option value="Agendado">Agendados</option>
            <option value="Atribuído">Atribuídos</option>
            <option value="Aguardando validação">Aguardando validação</option>
            <option value="Encerrado">Encerrados</option>
          </select>
        </div>

        {selected ? (
          <div role="region" aria-label="Ações do chamado selecionado" className="ticket-selection-bar">
            <div className="ticket-selection-bar__identity">
              <span className="font-semibold text-slate-900">ServiceNow: {selected.servicenow_number ?? "não informado"}</span>
              <span className="text-xs text-slate-600">FSM: {selected.ticket_number}</span>
              <OneitStatusBadge className={`ticket-status-badge ticket-status-badge--${statusFor(selected).style}`} tone={statusFor(selected).tone}>{statusFor(selected).label}</OneitStatusBadge>
            </div>
            <div className="ticket-selection-bar__actions">
              {selected.can_manage && ["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED"].includes(selected.operational_status) ? (
                <Link href={`/portal/tickets/${selected.id}/edit`} className="ticket-context-action oneit-action oneit-action--secondary">Editar chamado</Link>
              ) : null}
              {canCancel ? (
                <form action={cancelTicket} onSubmit={(event) => {
                  if (!window.confirm(`Cancelar ${selected.ticket_number} e retirar da fila? Ordens de serviço vinculadas também serão canceladas. A ação será registrada no histórico.`)) event.preventDefault();
                }}>
                  <input type="hidden" name="ticketId" value={selected.id} />
                  <input type="hidden" name="version" value={selected.version} />
                  <input type="hidden" name="reason" value="Cancelado pelo gestor a partir da fila de chamados" />
                  <CancelTicketButton />
                </form>
              ) : null}
              <button type="button" onClick={() => setSelectedId(null)} className="ticket-context-action ticket-context-action--quiet oneit-action oneit-action--quiet">Limpar seleção</button>
            </div>
          </div>
        ) : null}
      </div>

      {visible.length ? (
        <ul className="ticket-record-list" aria-label="Chamados encontrados">
          {visible.map((ticket) => (
            <li key={ticket.id}>
              <TicketRecord ticket={ticket} selected={selectedId === ticket.id} onSelect={() => setSelectedId(ticket.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="ticket-queue__empty" role="status">Nenhum chamado corresponde aos filtros atuais.</p>
      )}
    </section>
  );
}

function CancelTicketButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className="oneit-button oneit-button--danger oneit-action oneit-action--danger">
      {pending ? "Cancelando chamado…" : "Cancelar chamado"}
    </button>
  );
}

function TicketRecord({ ticket, selected, onSelect }: { ticket: Ticket; selected: boolean; onSelect: () => void }) {
  const current = statusFor(ticket);
  const primaryReference = ticket.servicenow_number ?? "Número não informado";

  return (
    <article className={`ticket-record${selected ? " ticket-record--selected" : ""}`} aria-label={`Chamado ServiceNow ${primaryReference}`}>
      <div className="ticket-record__header">
        <input
          aria-label={`Selecionar chamado ServiceNow ${primaryReference}, FSM ${ticket.ticket_number}`}
          type="radio"
          name="selected-ticket"
          checked={selected}
          onChange={onSelect}
          className="ticket-record__select"
        />
        <OneitStatusBadge className={`ticket-status-badge ticket-status-badge--${current.style}`} tone={current.tone}>{current.label}</OneitStatusBadge>
        <div className="ticket-record__identity">
          <span className="ticket-record__eyebrow">Chamado ServiceNow</span>
          <Link className="ticket-record__servicenow" href={`/portal/tickets/${ticket.id}`}>
            {primaryReference}
          </Link>
          <span className="ticket-record__secondary">FSM: {ticket.ticket_number}</span>
          <span className="ticket-record__opened">{openingLabel(ticket.servicenow_opened_at)}</span>
        </div>
      <div className="ticket-record__action"><TicketActions ticket={ticket} /></div>
      </div>

      <div className="ticket-record__details">
        <InfoField label="Solicitante">
          <strong className="ticket-record__requester">{ticket.requester_name ?? "Solicitante não identificado"}</strong>
          <span className="ticket-record__secondary"><span className="ticket-record__inline-label">Empresa</span> {ticket.customer_name}</span>
        </InfoField>
        <InfoField label="Polo">
          <strong>{ticket.location_name || "Polo não informado"}</strong>
          {ticket.location_region ? <span className="ticket-record__secondary">{ticket.location_region}</span> : null}
        </InfoField>
        <InfoField label="Serviço">
          <Link href={`/portal/tickets/${ticket.id}`} title={ticket.title} className="ticket-record__service-title">
            {ticket.title}
          </Link>
          <span className="ticket-record__secondary">{serviceLabel(ticket) || "Serviço não classificado"}</span>
        </InfoField>
        <InfoField label="Atendimento">
          <span><span className="ticket-record__inline-label">Técnico</span> {ticket.technician_name ?? "Sem técnico"}</span>
          <span><span className="ticket-record__inline-label">Visita</span> <TicketVisit ticket={ticket} /></span>
        </InfoField>
      </div>
    </article>
  );
}

function InfoField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="ticket-record__field"><span className="ticket-record__field-label">{label}</span>{children}</div>;
}

function serviceLabel(ticket: Ticket) {
  return [ticket.category_code, ticket.service_type_code].filter(Boolean).join(" / ");
}

function TicketVisit({ ticket }: { ticket: Ticket }) {
  const schedulingStatus = ticket.operational_status === "RESCHEDULED" ? "Reagendada"
    : ticket.operational_status === "AWAITING_SCHEDULING" ? "Aguardando agendamento"
      : ticket.scheduled_at && ticket.operational_status === "SCHEDULED" ? "Agendada" : null;
  return (
    <span className="ticket-record__visit">
      {formatVisit(ticket.scheduled_at)}
      {schedulingStatus ? <span className="ticket-record__secondary">{schedulingStatus}</span> : null}
    </span>
  );
}

function TicketActions({ ticket }: { ticket: Ticket }) {
  const action = ticket.action_state;
  if (action.state === "VIEW_RTO" && action.reportId && ticket.can_view_rto) {
    return <a className="ticket-row-action ticket-row-action--view oneit-action oneit-action--secondary" href={`/api/field-service/rto?reportId=${encodeURIComponent(action.reportId)}&redirect=1`} target="_blank" rel="noreferrer">Ver RTO</a>;
  }
  if (action.state === "DATA_INCONSISTENT") {
    const missingRto = action.code === "CLOSED_TICKET_RTO_NOT_FOUND";
    return <span className="ticket-row-diagnostic" title={`Diagnóstico interno: ${action.code ?? "DATA_INCONSISTENT"}`} role="status">{missingRto ? "Verificar RTO" : "Verificar dados"}</span>;
  }
  if (action.state === "VALIDATE_OS" || action.state === "GENERATE_RTO" || action.state === "CLOSE_TICKET") {
    const label = action.state === "VALIDATE_OS" ? "Validar OS" : action.state === "GENERATE_RTO" ? "Gerar RTO" : "Encerrar chamado";
    return <Link className="ticket-row-action ticket-row-action--operational oneit-action oneit-action--operational" href={reviewHref(action.orderId)}>{label}</Link>;
  }
  if (action.state === "SCHEDULE_VISIT") return <Link className="ticket-row-action ticket-row-action--operational oneit-action oneit-action--operational" href={`/portal/field-service?ticket=${encodeURIComponent(ticket.id)}`}>Agendar visita</Link>;
  if (action.state === "OPEN_TICKET") return <Link className="ticket-row-action ticket-row-action--operational oneit-action oneit-action--operational" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Acompanhar visita</Link>;
  if (action.state === "VIEW_DETAILS") return <Link className="ticket-row-action ticket-row-action--view oneit-action oneit-action--secondary" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Ver chamado</Link>;
  return null;
}

function openingLabel(value: string | null) {
  return value ? `Abertura: ${new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR")}` : "Abertura não informada";
}

function formatVisit(value: string | null) {
  return value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Sem agendamento";
}
