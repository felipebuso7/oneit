"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { reviewHref } from "@/lib/field-service/review-navigation";
import type { TicketActionState } from "@/lib/field-service/ticket-progress";
import { OneitStatusBadge } from "@/components/oneit-status-badge";
import { cancelTicket } from "@/app/(portal)/portal/tickets/actions";
import { canOfferTicketCancellation } from "@/lib/tickets/queue-permissions";
import {
  clampTicketQueueColumnWidth,
  defaultTicketQueuePreferences,
  getTicketQueuePreferencesSnapshot,
  parseTicketQueuePreferences,
  reorderTicketQueueColumns,
  subscribeToTicketQueuePreferences,
  ticketQueueColumnConfig,
  ticketQueueColumns,
  type TicketQueueColumn,
  type TicketQueuePreferences,
  writeTicketQueuePreferencesSnapshot,
} from "@/lib/tickets/queue-table-preferences";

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
type Sort = { column: TicketQueueColumn; direction: "ascending" | "descending" };

const labels: Record<string, string> = {
  NEW: "Novo",
  TRIAGE: "Em triagem",
  AWAITING_SCHEDULING: "Aguardando despacho",
  SCHEDULED: "Agendado",
  ASSIGNED: "Atribuído",
  TECHNICALLY_COMPLETED: "Concluído tecnicamente",
  CANCELLED: "Cancelado",
};

// O servidor ainda valida o papel do usuário. O Administrador Master pode
// cancelar também chamados com OS iniciada, conforme a regra atual.
function statusFor(ticket: Ticket) {
  if (ticket.administrative_status === "CLOSED") return { label: "Encerrado", tone: "neutral" as const };
  if (ticket.action_state.state === "VALIDATE_OS") return { label: "Aguardando validação", tone: "warning" as const };
  if (ticket.action_state.state === "GENERATE_RTO") return { label: "RTO pendente", tone: "warning" as const };
  if (ticket.action_state.state === "CLOSE_TICKET") return { label: "Aguardando encerramento", tone: "warning" as const };
  return { label: labels[ticket.operational_status] ?? "Aberto", tone: "success" as const };
}

export function TicketsTable({ tickets, userId }: { tickets: Ticket[]; userId: string }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [customer, setCustomer] = useState("ALL");
  const [location, setLocation] = useState("ALL");
  const [technician, setTechnician] = useState("ALL");
  const [openedFrom, setOpenedFrom] = useState("");
  const [openedTo, setOpenedTo] = useState("");
  const [sort, setSort] = useState<Sort | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggedColumn, setDraggedColumn] = useState<TicketQueueColumn | null>(null);
  const [preferenceMessage, setPreferenceMessage] = useState("");
  const resizeSession = useRef<{ column: TicketQueueColumn; pointerId: number; startX: number; startWidth: number } | null>(null);
  const storageKey = `oneit.ticket-queue.preferences.v1.${userId}`;
  const subscribe = useCallback((onChange: () => void) => subscribeToTicketQueuePreferences(storageKey, onChange), [storageKey]);
  const getSnapshot = useCallback(() => getTicketQueuePreferencesSnapshot(storageKey), [storageKey]);
  const savedPreferences = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const preferences = useMemo(() => parseTicketQueuePreferences(savedPreferences), [savedPreferences]);

  const customers = useMemo(() => uniqueOptions(tickets.map((ticket) => ticket.customer_name)), [tickets]);
  const locations = useMemo(() => uniqueOptions(tickets.map((ticket) => ticket.location_name)), [tickets]);
  const technicians = useMemo(() => uniqueOptions(tickets.map((ticket) => ticket.technician_name)), [tickets]);
  const invalidDateRange = Boolean(openedFrom && openedTo && openedFrom > openedTo);
  const visible = useMemo(() => {
    if (invalidDateRange) return [];
    const query = search.trim().toLocaleLowerCase("pt-BR");
    const filtered = tickets.filter((ticket) => {
      const text = `${ticket.ticket_number} ${ticket.servicenow_number ?? ""} ${ticket.title} ${ticket.category_code ?? ""} ${ticket.service_type_code ?? ""} ${ticket.requester_name ?? ""} ${ticket.customer_name} ${ticket.location_name} ${ticket.location_region ?? ""} ${ticket.technician_name ?? ""}`.toLocaleLowerCase("pt-BR");
      const opened = (ticket.servicenow_opened_at ?? "").slice(0, 10);
      return text.includes(query)
        && (status === "ALL" || statusFor(ticket).label === status)
        && (customer === "ALL" || ticket.customer_name === customer)
        && (location === "ALL" || ticket.location_name === location)
        && (technician === "ALL" || ticket.technician_name === technician)
        && (!openedFrom || (opened && opened >= openedFrom))
        && (!openedTo || (opened && opened <= openedTo));
    });
    if (!sort) return filtered;
    return [...filtered].sort((left, right) => compareTickets(left, right, sort));
  }, [tickets, search, status, customer, location, technician, openedFrom, openedTo, invalidDateRange, sort]);
  const selected = selectedId ? visible.find((ticket) => ticket.id === selectedId) ?? null : null;
  const canDelete = selected ? canOfferTicketCancellation(selected) : false;
  const totalWidth = preferences.order.reduce((total, column) => total + preferences.widths[column], 0);

  function updatePreferences(update: (current: TicketQueuePreferences) => TicketQueuePreferences) {
    const next = update(preferences);
    const persisted = writeTicketQueuePreferencesSnapshot(storageKey, next);
    setPreferenceMessage(persisted ? "" : "Não foi possível salvar a personalização neste navegador; ela vale apenas até fechar esta página.");
  }

  function moveColumn(source: TicketQueueColumn, target: TicketQueueColumn) {
    updatePreferences((current) => ({ ...current, order: reorderTicketQueueColumns(current.order, source, target) }));
    setPreferenceMessage(`${ticketQueueColumnConfig[source].label} reposicionada.`);
  }

  function handleColumnKeyDown(event: KeyboardEvent<HTMLTableCellElement>, column: TicketQueueColumn) {
    if ((event.target as HTMLElement).closest("[role='separator']") || !event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = preferences.order.indexOf(column);
    const targetIndex = Math.min(preferences.order.length - 1, Math.max(0, currentIndex + (event.key === "ArrowLeft" ? -1 : 1)));
    const target = preferences.order[targetIndex];
    if (target && target !== column) moveColumn(column, target);
  }

  function resizeByKeyboard(event: KeyboardEvent<HTMLSpanElement>, column: TicketQueueColumn) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const increment = event.shiftKey ? 24 : 8;
    updatePreferences((current) => {
      const currentWidth = current.widths[column];
      const { minWidth, maxWidth } = ticketQueueColumnConfig[column];
      const nextWidth = event.key === "Home" ? minWidth : event.key === "End" ? maxWidth : currentWidth + (event.key === "ArrowRight" ? increment : -increment);
      return { ...current, widths: { ...current.widths, [column]: clampTicketQueueColumnWidth(column, nextWidth) } };
    });
  }

  function restoreDefaults() {
    updatePreferences(() => ({ order: [...defaultTicketQueuePreferences.order], widths: { ...defaultTicketQueuePreferences.widths } }));
    setPreferenceMessage("Ordem e larguras padrão restauradas.");
  }

  function renderCell(ticket: Ticket, column: TicketQueueColumn, rowSelected: boolean, onSelect: () => void): ReactNode {
    const service = [ticket.category_code, ticket.service_type_code].filter(Boolean).join(" / ");
    switch (column) {
      case "status": {
        const current = statusFor(ticket);
        return <div className="ticket-queue-status-cell">
          <input aria-label={`Selecionar ${ticket.ticket_number}`} type="radio" name="selected-ticket" checked={rowSelected} onChange={onSelect} />
          <OneitStatusBadge tone={current.tone} className="ticket-queue-badge">{current.label}</OneitStatusBadge>
        </div>;
      }
      case "fsm":
        return <Link className="ticket-queue-primary-link" href={`/portal/tickets/${ticket.id}`} title={ticket.ticket_number} aria-label={`Abrir detalhes do chamado ${ticket.ticket_number}`}>{ticket.ticket_number}</Link>;
      case "servicenow":
        return <>
          <span className="ticket-queue-cell-text" title={ticket.servicenow_number ?? "ServiceNow não informado"}>{ticket.servicenow_number ?? "Não informado"}</span>
          <span className="ticket-queue-secondary" title={openingLabel(ticket.servicenow_opened_at)}>{openingLabel(ticket.servicenow_opened_at)}</span>
        </>;
      case "requester":
        return <>
          <span className="ticket-queue-cell-text" title={ticket.requester_name ?? "Solicitante não identificado"}>{ticket.requester_name ?? "Solicitante não identificado"}</span>
          <span className="ticket-queue-secondary" title={ticket.customer_name}>{ticket.customer_name}</span>
        </>;
      case "location":
        return <>
          <span className="ticket-queue-cell-text" title={ticket.location_name}>{ticket.location_name}</span>
          {ticket.location_region && <span className="ticket-queue-secondary" title={ticket.location_region}>{ticket.location_region}</span>}
        </>;
      case "service":
        return <>
          <Link href={`/portal/tickets/${ticket.id}`} className="ticket-queue-cell-text ticket-queue-service-link" title={ticket.title}>{ticket.title}</Link>
          <span className="ticket-queue-secondary" title={service || "Serviço não classificado"}>{service || "Serviço não classificado"}</span>
        </>;
      case "technician":
        return <span className={`ticket-queue-cell-text ${ticket.technician_name ? "" : "ticket-queue-muted"}`} title={ticket.technician_name ?? "Sem técnico"}>{ticket.technician_name ?? "Sem técnico"}</span>;
      case "schedule":
        return <>
          <span className={`ticket-queue-cell-text tabular-nums ${ticket.scheduled_at ? "" : "ticket-queue-muted"}`} title={formatVisit(ticket.scheduled_at)}>{formatVisit(ticket.scheduled_at)}</span>
          {ticket.operational_status === "RESCHEDULED" && <span className="ticket-queue-secondary">Reagendada</span>}
        </>;
    }
  }

  return <section className="ticket-queue oneit-card mt-6 overflow-hidden" aria-label="Fila de chamados">
    <div className="ticket-queue-toolbar border-b border-[var(--oneit-line)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">Fila de chamados</h2>
        <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600" aria-live="polite">{visible.length} de {tickets.length}</span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
        <input aria-label="Pesquisar chamados" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar ServiceNow, FSM, solicitante, polo, serviço ou técnico" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <select aria-label="Filtrar situação" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="ALL">Todas as situações</option>
          <option value="Novo">Novos</option>
          <option value="Em triagem">Em triagem</option>
          <option value="Aguardando despacho">Aguardando despacho</option>
          <option value="Agendado">Agendados</option>
          <option value="Atribuído">Atribuídos</option>
          <option value="Concluído tecnicamente">Concluídos tecnicamente</option>
          <option value="Aguardando validação">Aguardando validação</option>
          <option value="RTO pendente">RTO pendente</option>
          <option value="Aguardando encerramento">Aguardando encerramento</option>
          <option value="Encerrado">Encerrados</option>
          <option value="Cancelado">Cancelados</option>
        </select>
      </div>

      <details className="ticket-queue-more-filters mt-2">
        <summary>Mais filtros</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 text-xs font-medium text-slate-600">Empresa
            <select aria-label="Filtrar empresa" value={customer} onChange={(event) => setCustomer(event.target.value)} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800">
              <option value="ALL">Todas as empresas</option>{customers.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-600">Polo
            <select aria-label="Filtrar polo" value={location} onChange={(event) => setLocation(event.target.value)} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800">
              <option value="ALL">Todos os polos</option>{locations.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-600">Técnico
            <select aria-label="Filtrar técnico" value={technician} onChange={(event) => setTechnician(event.target.value)} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800">
              <option value="ALL">Todos os técnicos</option>{technicians.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-600">Abertura a partir de
            <input aria-label="Filtrar abertura a partir de" type="date" value={openedFrom} onChange={(event) => setOpenedFrom(event.target.value)} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800" />
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-600">Abertura até
            <input aria-label="Filtrar abertura até" type="date" value={openedTo} onChange={(event) => setOpenedTo(event.target.value)} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800" />
          </label>
        </div>
        {invalidDateRange && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">A data inicial deve ser anterior ou igual à data final.</p>}
      </details>

      <div className="ticket-queue-preference-row mt-3 flex flex-wrap items-center justify-between gap-2">
        <details className="ticket-queue-preferences">
          <summary>Personalizar colunas</summary>
          <div className="ticket-queue-preferences-panel">
            <p>Arraste um cabeçalho para reorganizar. Foque o cabeçalho e use Alt + setas para movê-lo; use o controle de largura por teclado ou mouse.</p>
            <button type="button" onClick={restoreDefaults}>Restaurar ordem e larguras padrão</button>
          </div>
        </details>
        <span className="sr-only" aria-live="polite">{preferenceMessage}</span>
      </div>

      <div className="ticket-queue-context-slot" aria-live="polite">
      {selected ? <div role="region" aria-label="Ações do chamado selecionado" className="ticket-queue-context flex flex-wrap items-center gap-2 border-t border-slate-200">
        <span className="mr-1 text-xs font-semibold text-slate-700">{selected.ticket_number}</span>
        <OneitStatusBadge tone={statusFor(selected).tone}>{statusFor(selected).label}</OneitStatusBadge>
        <TicketActions ticket={selected} />
        {selected.can_manage && ["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED"].includes(selected.operational_status)
          ? <a href={`/portal/tickets/${selected.id}/edit`} className="oneit-action oneit-action--secondary rounded-md bg-white px-3 py-2 text-xs font-semibold text-sky-800 ring-1 ring-slate-300 hover:bg-sky-50">Editar chamado</a>
          : null}
        {canDelete && <form className="order-last w-full border-t border-slate-200 pt-2 sm:ml-auto sm:w-auto sm:border-0 sm:pt-0" action={cancelTicket} onSubmit={(event) => {
          if (!window.confirm(`Cancelar ${selected.ticket_number} e retirar da fila? Ordens de serviço vinculadas também serão canceladas. A ação será registrada no histórico.`)) event.preventDefault();
        }}>
          <input type="hidden" name="ticketId" value={selected.id} />
          <input type="hidden" name="version" value={selected.version} />
          <input type="hidden" name="reason" value="Cancelado pelo gestor a partir da fila de chamados" />
          <CancelTicketButton />
        </form>}
        <button type="button" onClick={() => setSelectedId(null)} className="oneit-action oneit-action--secondary rounded-md px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white">Limpar seleção</button>
      </div> : <span className="ticket-queue-context-hint">Selecione uma linha para ver as ações disponíveis.</span>}
      </div>
    </div>

    <div className="ticket-queue-table-region overflow-auto" role="region" aria-label="Tabela de chamados" tabIndex={0}>
      <table data-oneit-data-table className="ticket-queue-table w-full table-fixed border-collapse text-left" style={{ minWidth: `${totalWidth}px` }}>
        <caption className="sr-only">Fila operacional de chamados</caption>
        <colgroup>
          {preferences.order.map((column) => <col key={column} className={`ticket-column-${column}`} style={{ width: `${preferences.widths[column]}px` }} />)}
        </colgroup>
        <thead><tr>
          {preferences.order.map((column) => <th
            key={column}
            scope="col"
            aria-sort={sort?.column === column ? sort.direction : "none"}
            className={`ticket-column-${column} ${draggedColumn === column ? "is-dragged" : ""}`}
            draggable
            tabIndex={0}
            aria-label={`${ticketQueueColumnConfig[column].label}. Arraste para reorganizar. Use Alt e as setas esquerda ou direita.`}
            onKeyDown={(event) => handleColumnKeyDown(event, column)}
            onDragStart={(event) => {
              if ((event.target as HTMLElement).closest("[role=separator], button")) { event.preventDefault(); return; }
              setDraggedColumn(column);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", column);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const source = event.dataTransfer.getData("text/plain") as TicketQueueColumn;
              if (ticketQueueColumns.includes(source)) moveColumn(source, column);
              setDraggedColumn(null);
            }}
            onDragEnd={() => setDraggedColumn(null)}
          >
            <button type="button" className="ticket-queue-sort-button" onClick={(event) => {
              event.stopPropagation();
              setSort((current) => current?.column === column
                ? { column, direction: current.direction === "ascending" ? "descending" : "ascending" }
                : { column, direction: "ascending" });
            }} aria-label={`Ordenar por ${ticketQueueColumnConfig[column].label}${sort?.column === column ? (sort.direction === "ascending" ? ", ordem crescente" : ", ordem decrescente") : ""}`}>
              {ticketQueueColumnConfig[column].label}{sort?.column === column ? (sort.direction === "ascending" ? " ↑" : " ↓") : ""}
            </button>
            <span
              role="separator"
              aria-label={`Redimensionar coluna ${ticketQueueColumnConfig[column].label}`}
              aria-orientation="vertical"
              aria-valuemin={ticketQueueColumnConfig[column].minWidth}
              aria-valuemax={ticketQueueColumnConfig[column].maxWidth}
              aria-valuenow={preferences.widths[column]}
              tabIndex={0}
              className="ticket-queue-resizer"
              onPointerDown={(event: PointerEvent<HTMLSpanElement>) => {
                event.preventDefault();
                event.stopPropagation();
                resizeSession.current = { column, pointerId: event.pointerId, startX: event.clientX, startWidth: preferences.widths[column] };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event: PointerEvent<HTMLSpanElement>) => {
                const session = resizeSession.current;
                if (!session || session.pointerId !== event.pointerId) return;
                const delta = event.clientX - session.startX;
                updatePreferences((current) => ({ ...current, widths: { ...current.widths, [column]: clampTicketQueueColumnWidth(column, session.startWidth + delta) } }));
              }}
              onPointerUp={() => { resizeSession.current = null; }}
              onPointerCancel={() => { resizeSession.current = null; }}
              onKeyDown={(event) => resizeByKeyboard(event, column)}
            />
          </th>)}
        </tr></thead>
        <tbody>
          {visible.map((ticket) => <tr
            key={ticket.id}
            className={`ticket-queue-row ${selectedId === ticket.id ? "is-selected" : ""}`}
            aria-selected={selectedId === ticket.id}
            onClick={(event) => {
              if (isTicketRowControl(event.target)) return;
              setSelectedId(ticket.id);
            }}
            onDoubleClick={(event) => {
              if (isTicketRowControl(event.target)) return;
              router.push(`/portal/tickets/${encodeURIComponent(ticket.id)}`);
            }}
          >
            {preferences.order.map((column) => <td key={column} className={`ticket-column-${column}`}>{renderCell(ticket, column, selectedId === ticket.id, () => setSelectedId(ticket.id))}</td>)}
          </tr>)}
          {!visible.length && <tr><td colSpan={8} className="ticket-queue-empty">Nenhum chamado corresponde aos filtros atuais.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}

function isTicketRowControl(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest("a, button, input, select, textarea, [role='separator'], [data-ticket-row-control]"));
}

function uniqueOptions(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value?.trim())))].sort((left, right) => left.localeCompare(right, "pt-BR", { sensitivity: "base" }));
}

function compareTickets(left: Ticket, right: Ticket, sort: Sort) {
  let leftValue: string;
  let rightValue: string;
  switch (sort.column) {
    case "status": leftValue = statusFor(left).label; rightValue = statusFor(right).label; break;
    case "fsm": leftValue = left.ticket_number; rightValue = right.ticket_number; break;
    case "servicenow": leftValue = left.servicenow_number ?? ""; rightValue = right.servicenow_number ?? ""; break;
    case "requester": leftValue = left.requester_name ?? ""; rightValue = right.requester_name ?? ""; break;
    case "location": leftValue = left.location_name; rightValue = right.location_name; break;
    case "service": leftValue = left.title; rightValue = right.title; break;
    case "technician": leftValue = left.technician_name ?? ""; rightValue = right.technician_name ?? ""; break;
    case "schedule": leftValue = left.scheduled_at ?? ""; rightValue = right.scheduled_at ?? ""; break;
  }
  const result = leftValue.localeCompare(rightValue, "pt-BR", { numeric: true, sensitivity: "base" });
  return (sort.direction === "ascending" ? result : -result) || left.id.localeCompare(right.id);
}

function CancelTicketButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} aria-busy={pending} className="oneit-button oneit-button--danger">
    {pending ? "Cancelando chamado…" : "Excluir chamado"}
  </button>;
}

function TicketActions({ ticket }: { ticket: Ticket }) {
  const action = ticket.action_state;
  if (action.state === "VIEW_RTO" && action.reportId && ticket.can_view_rto) {
    return <a className="ticket-queue-context-action oneit-action oneit-action--operational" href={`/api/field-service/rto?reportId=${encodeURIComponent(action.reportId)}&redirect=1`} target="_blank" rel="noreferrer">Ver RTO</a>;
  }
  if (action.state === "DATA_INCONSISTENT") {
    const missingRto = action.code === "CLOSED_TICKET_RTO_NOT_FOUND";
    return <span className="ticket-queue-diagnostic" title={`Diagnóstico interno: ${action.code ?? "DATA_INCONSISTENT"}`}>{missingRto ? "Verificar RTO" : "Verificar dados"}</span>;
  }
  if (action.state === "VALIDATE_OS" || action.state === "GENERATE_RTO" || action.state === "CLOSE_TICKET") {
    return <Link className="ticket-queue-context-action oneit-action oneit-action--operational" href={reviewHref(action.orderId)}>{action.state === "VALIDATE_OS" ? "Validar OS" : action.state === "GENERATE_RTO" ? "Gerar RTO" : "Encerrar chamado"}</Link>;
  }
  if (action.state === "SCHEDULE_VISIT") return <Link className="ticket-queue-context-action oneit-action oneit-action--operational" href={`/portal/field-service?ticket=${encodeURIComponent(ticket.id)}`}>Agendar visita</Link>;
  if (action.state === "OPEN_TICKET") return <Link className="ticket-queue-context-action oneit-action oneit-action--operational" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Acompanhar visita</Link>;
  if (action.state === "VIEW_DETAILS") return <Link className="ticket-queue-context-action oneit-action oneit-action--operational" href={`/portal/tickets/${encodeURIComponent(ticket.id)}`}>Ver chamado</Link>;
  return null;
}

function openingLabel(value: string | null) {
  return value ? `Abertura: ${new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR")}` : "Abertura não informada";
}

function formatVisit(value: string | null) {
  return value
    ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })
    : "Sem agendamento";
}
