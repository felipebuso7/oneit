import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const tickets = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");

describe("contratos responsivos do portal operacional", () => {
  it("mantém a lista de chamados navegável e reorganiza os dados em telas estreitas", () => {
    expect(tickets).toContain('<ul className="ticket-record-list" aria-label="Chamados encontrados">');
    expect(tickets).toContain("ticket-record__details");
    expect(css).toContain(".ticket-queue { container: tickets / inline-size; }");
    expect(css).toContain(".ticket-record__details { display: grid;");
    expect(css).toContain("@media (max-width: 900px)");
    expect(css).toContain("@media (max-width: 560px)");
    expect(css).toContain(".ticket-record__details { grid-template-columns: minmax(0, 1fr);");
  });

  it("empilha cabeçalhos e libera o conteúdo em viewport estreito", () => {
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain(".oneit-page-header { align-items: stretch; flex-direction: column;");
    expect(css).toContain(".oneit-page-heading-row { align-items: stretch; flex-direction: column; }");
    expect(css).toContain("[data-oneit-sidebar-offset] { margin-left: 0 !important;");
    expect(css).toContain(".oneit-portal-sidebar");
  });
});
