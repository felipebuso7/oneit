import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("tickets queue UI contract", () => {
  const source = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");
  const preferenceContract = readFileSync("src/lib/tickets/queue-table-preferences.ts", "utf8");
  const actionDomain = readFileSync("src/lib/field-service/ticket-progress.ts", "utf8");

  it("oferece exclusão somente na barra do chamado selecionado e autorizado", () => {
    expect(source).toContain('aria-label="Ações do chamado selecionado"');
    expect(source).toContain("canOfferTicketCancellation(selected)");
    expect(source).toContain("Ordens de serviço vinculadas também serão canceladas");
    expect(source.slice(source.indexOf("function TicketActions"))).not.toContain("cancelTicket");
  });

  it("mantém busca, filtro e as oito colunas operacionais na ordem definida", () => {
    expect(source).toContain('aria-label="Pesquisar chamados"');
    expect(source).toContain('aria-label="Filtrar situação"');
    expect(source).toContain("Todas as situações");
    expect(preferenceContract).toContain('label: "Chamado FSM"');
    expect(preferenceContract).toContain('label: "ServiceNow"');
    expect(preferenceContract).toContain('label: "Solicitante"');
    expect(preferenceContract).toContain('label: "Agendamento"');
    expect(source).not.toContain("<th scope=\"col\">Ação</th>");
    expect(source).toContain("ticket-queue-context");
    expect(source).toContain("ticket-queue-table-region");
    expect(source).toContain('const storageKey = `oneit.ticket-queue.preferences.v1.${userId}`');
    expect(source).toContain("useSyncExternalStore");
    expect(source).toContain("draggable");
    expect(source).toContain("event.altKey");
    expect(source).toContain('role="separator"');
    expect(source).toContain("Restaurar ordem e larguras padrão");
    expect(source).toContain("data-oneit-data-table");
    expect(source).toContain('aria-label="Filtrar empresa"');
    expect(source).toContain('aria-label="Filtrar polo"');
    expect(source).toContain('aria-label="Filtrar técnico"');
    expect(source).toContain('aria-label="Filtrar abertura a partir de"');
    expect(source).toContain('aria-label="Filtrar abertura até"');
    expect(source).toContain("compareTickets(left, right, sort)");
    expect(source).toContain('aria-sort={sort?.column === column ? sort.direction : "none"}');
  });

  it("mantém a fila em tabela compacta com seleção e sem linhas em formato de cartão", () => {
    expect(source).toContain("ticket-queue-row");
    expect(source).toContain("Selecionar ${ticket.ticket_number}");
    expect(source).toContain("Sem técnico");
    expect(source).toContain("Sem agendamento");
    expect(source).not.toContain("TicketQueueCard");
    expect(source).not.toContain("ticket-queue-cards");
  });

  it("seleciona com um clique e abre os detalhes com duplo clique sem interceptar controles", () => {
    expect(source).toContain("onClick={(event) => {");
    expect(source).toContain("setSelectedId(ticket.id);");
    expect(source).toContain("onDoubleClick={(event) => {");
    expect(source).toContain("router.push(`/portal/tickets/${encodeURIComponent(ticket.id)}`)");
    expect(source).toContain('target.closest("a, button, input, select, textarea, [role=\'separator\'], [data-ticket-row-control]")');
    expect(source).toContain("aria-selected={selectedId === ticket.id}");
    expect(source).toContain("Abrir detalhes do chamado ${ticket.ticket_number}");
  });

  it("reserva o espaço das ações para o duplo clique não atingir outra linha após a seleção", () => {
    expect(source).toContain('<div className="ticket-queue-context-slot" aria-live="polite">');
    expect(source).toContain('ticket-queue-context-hint">Selecione uma linha para ver as ações disponíveis.');
    expect(source).toContain('className="ticket-queue-context flex flex-wrap items-center gap-2 border-t border-slate-200"');
  });

  it("mantém ações operacionais contextuais sem ampliar as linhas da tabela", () => {
    expect(source).toContain(">Agendar visita</Link>");
    expect(source).toContain('action.state === "VIEW_RTO"');
    expect(source).toContain('action.state === "VALIDATE_OS"');
    expect(source).toContain(">Acompanhar visita</Link>");
    expect(source).toContain("Nenhum chamado corresponde aos filtros atuais.");
  });

  it("renders only the state selected by the server-side persisted context", () => {
    const actions = source.slice(source.indexOf("function TicketActions"));
    expect(actions).toContain('action.state === "DATA_INCONSISTENT"');
    expect(actions).toContain("action.reportId");
    expect(actions).not.toContain('ticket.operational_status === "TECHNICALLY_COMPLETED"');
    expect(actionDomain).toContain('state: "ACTION_UNAVAILABLE"');
  });
});
