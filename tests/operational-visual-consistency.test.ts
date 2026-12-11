import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const tickets = readFileSync("src/components/tickets/tickets-table.tsx", "utf8");
const dispatch = readFileSync("src/app/(portal)/portal/field-service/dispatch-workspace.tsx", "utf8");

describe("consistência visual da operação", () => {
  it("usa a mesma família de ações e foco em chamados e agendamento", () => {
    expect(tickets).toContain("oneit-action oneit-action--operational");
    expect(tickets).toContain("oneit-action oneit-action--secondary");
    expect(dispatch).toContain("oneit-action oneit-action--primary");
    expect(dispatch).toContain("oneit-action oneit-action--secondary");
    expect(css).toContain(".oneit-action:focus-visible, .oneit-button:focus-visible");
    expect(css).toContain("border-radius: var(--oneit-radius-control)");
  });

  it("separa visualmente chamado novo, atenção, agendado, atribuído, concluído e encerrado", () => {
    for (const status of ["new", "attention", "scheduled", "assigned", "completed", "closed"]) {
      expect(css).toContain(`.ticket-status-badge--${status}`);
    }
    expect(dispatch).toContain("dispatch-ticket__status--${ticketStatusKind(ticket.operational_status)}");
  });

  it("mantém controles e ações táteis em telas estreitas", () => {
    expect(css).toContain("@media (max-width: 640px)");
    expect(css).toContain(".oneit-action, .oneit-button, .ticket-context-action, .ticket-row-action");
    expect(css).toContain("min-height: 44px");
  });
});
