import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const tickets = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");

describe("contratos responsivos do portal operacional", () => {
  it("mantém a tabela de chamados navegável e preserva identificadores essenciais em telas estreitas", () => {
    expect(tickets).toContain('aria-label="Tabela de chamados"');
    expect(tickets).toContain("ticket-queue-table");
    expect(tickets).toContain('className={`ticket-column-${column}`}');
    expect(css).toContain(".ticket-queue { container: tickets / inline-size; }");
    expect(css).toContain("@media (max-width: 1100px)");
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain(".ticket-column-location, .ticket-column-service, .ticket-column-technician, .ticket-column-schedule { display: none; }");
    expect(css).toContain(".ticket-column-servicenow { width: 96px !important; }");
  });

  it("empilha cabeçalhos e libera o conteúdo em viewport estreito", () => {
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain(".oneit-page-header { align-items: stretch; flex-direction: column;");
    expect(css).toContain(".oneit-page-heading-row { align-items: stretch; flex-direction: column; }");
    expect(css).toContain("[data-oneit-sidebar-offset] { margin-left: 0 !important;");
    expect(css).toContain(".oneit-portal-sidebar");
  });
});
