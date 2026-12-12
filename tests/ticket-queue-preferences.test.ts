import { describe, expect, it } from "vitest";
import {
  defaultTicketQueuePreferences,
  parseTicketQueuePreferences,
  reorderTicketQueueColumns,
  ticketQueueColumnConfig,
} from "../src/lib/tickets/queue-table-preferences";

describe("preferências da tabela de chamados", () => {
  it("mantém a largura padrão total compacta para exibir as colunas no desktop", () => {
    expect(Object.values(defaultTicketQueuePreferences.widths).reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(960);
  });

  it("restaura todas as colunas na ordem e largura padrão após dado inválido", () => {
    expect(parseTicketQueuePreferences("{ inválido")).toEqual(defaultTicketQueuePreferences);
  });

  it("preserva todas as colunas e completa colunas ausentes na ordem salva", () => {
    const saved = JSON.stringify({ order: ["service", "status", "service", "unknown"], widths: {} });
    const restored = parseTicketQueuePreferences(saved);
    expect(restored.order).toHaveLength(8);
    expect(new Set(restored.order).size).toBe(8);
    expect(restored.order.slice(0, 2)).toEqual(["service", "status"]);
  });

  it("limita larguras carregadas aos mínimos e máximos permitidos", () => {
    const restored = parseTicketQueuePreferences(JSON.stringify({
      order: defaultTicketQueuePreferences.order,
      widths: { status: 1, requester: 99999, service: 183.4 },
    }));
    expect(restored.widths.status).toBe(ticketQueueColumnConfig.status.minWidth);
    expect(restored.widths.requester).toBe(ticketQueueColumnConfig.requester.maxWidth);
    expect(restored.widths.service).toBe(183);
  });

  it("reordena sem descartar colunas obrigatórias", () => {
    const order = reorderTicketQueueColumns([...defaultTicketQueuePreferences.order], "service", "fsm");
    expect(order).toHaveLength(8);
    expect(order.slice(0, 3)).toEqual(["status", "service", "fsm"]);
    expect(order).toContain("servicenow");
  });
});
