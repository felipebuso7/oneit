import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("tickets queue UI contract", () => {
  const source = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");
  const actionDomain = readFileSync("src/lib/field-service/ticket-progress.ts", "utf8");

  it("oferece exclusão somente na barra do chamado selecionado e autorizado", () => {
    expect(source).toContain('aria-label="Ações do chamado selecionado"');
    expect(source).toContain("canOfferTicketCancellation(selected)");
    expect(source).toContain("Ordens de serviço vinculadas também serão canceladas");
    expect(source.slice(source.indexOf("function TicketActions"))).not.toContain("cancelTicket");
  });

  it("mantém busca, filtro de situação e colunas identificáveis na fila", () => {
    expect(source).toContain('aria-label="Pesquisar chamados"');
    expect(source).toContain('aria-label="Filtrar situação"');
    expect(source).toContain("Todas as situações");
    expect(source).toContain('aria-label="Chamados encontrados"');
    expect(source).toContain('aria-label={`Chamado ServiceNow');
    expect(source).toContain("ticket-record__servicenow");
    expect(source).toContain("ticket-record__secondary");
    expect(source).toContain('label="Solicitante"');
    expect(source).toContain('label="Polo"');
    expect(source).toContain('label="Serviço"');
    expect(source).toContain('label="Atendimento"');
  });

  it("keeps the operational actions visible without breaking row layout", () => {
    expect(source).toContain("Agendar visita");
    expect(source).toContain('action.state === "VIEW_RTO"');
    expect(source).toContain('action.state === "VALIDATE_OS"');
    expect(source).toContain("Acompanhar visita");
    expect(source).toContain("ticket-row-action--operational");
    expect(source).toContain("ticket-row-action--view");
    expect(source).toContain("Nenhum chamado corresponde aos filtros atuais.");
  });

  it("prioritizes the ServiceNow number and keeps FSM as a secondary identifier", () => {
    const identity = source.slice(source.indexOf("function TicketRecord"), source.indexOf("function InfoField"));
    expect(identity).toContain("Chamado ServiceNow");
    expect(identity).toContain("ticket.servicenow_number");
    expect(identity).toContain("FSM: {ticket.ticket_number}");
    expect(identity).toContain("Solicitante");
    expect(identity).toContain("Empresa");
    expect(identity).toContain("Polo");
  });

  it("keeps cancellation contextual and presents the action accurately", () => {
    expect(source).toContain("canOfferTicketCancellation(selected)");
    expect(source).toContain('aria-label="Ações do chamado selecionado"');
    expect(source).toContain("Cancelar chamado");
    expect(source).not.toContain("Excluir chamado");
  });

  it("renders only the state selected by the server-side persisted context", () => {
    const actions = source.slice(source.indexOf("function TicketActions"));
    expect(actions).toContain('action.state === "DATA_INCONSISTENT"');
    expect(actions).toContain("action.reportId");
    expect(actions).not.toContain('ticket.operational_status === "TECHNICALLY_COMPLETED"');
    expect(actionDomain).toContain('state: "ACTION_UNAVAILABLE"');
  });

  it("distinguishes operational states without changing the server-provided action", () => {
    expect(source).toContain('ticket.operational_status === "SCHEDULED"');
    expect(source).toContain('ticket.operational_status === "ASSIGNED"');
    expect(source).toContain('ticket.operational_status === "TECHNICALLY_COMPLETED"');
    expect(source).toContain('ticket.administrative_status === "CLOSED"');
    expect(source).toContain("ticket-status-badge--${statusFor(selected).style}");
    expect(source).toContain("ticket-status-badge--${current.style}");
  });
});
