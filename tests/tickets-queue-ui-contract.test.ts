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
    expect(source).toContain("ticket-queue-action");
    expect(source).toContain("data-oneit-data-table");
  });

  it("keeps the operational actions visible without breaking row layout", () => {
    expect(source).toContain("Agendar visita →");
    expect(source).toContain('action.state === "VIEW_RTO"');
    expect(source).toContain('action.state === "VALIDATE_OS"');
    expect(source).toContain("Acompanhar visita →");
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
