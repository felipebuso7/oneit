import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("tickets queue UI contract", () => {
  const source = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");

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
    expect(source).toContain("Validar OS →");
    expect(source).toContain("Nenhum chamado corresponde aos filtros atuais.");
  });

  it("prioritizes validation status before administrative closure", () => {
    expect(source.indexOf('if (ticket.field_progress)')).toBeLessThan(source.indexOf('if (ticket.administrative_status === "CLOSED")'));
  });
});
