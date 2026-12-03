import { describe, expect, it } from "vitest";
import { buildWhatsAppMessage, buildWhatsAppUrl } from "../src/lib/field-service/whatsapp-message";

describe("mensagem centralizada de WhatsApp", () => {
  const input = { technicianName: "Técnico João", ticketNumber: "CH-1", orderNumber: "OS-1", customer: "Cliente Águas", unit: "Polo Centro", address: "Rua São José, 10", scheduledAt: "2026-11-29T10:00:00Z", description: "Instalação de válvula", accessUrl: "https://oneit.tec.br/field-service/partner/access#token=x" };

  it("preserva dados operacionais e acentuação sem dados financeiros", () => {
    const message = buildWhatsAppMessage(input);
    expect(message).toContain("Técnico João");
    expect(message).toContain("OS: OS-1");
    expect(message).toContain("Cliente Águas");
    expect(message).toContain("*ABRIR ATENDIMENTO*");
    expect(message).not.toContain("R$");
  });

  it("codifica a mensagem no Click to Chat", () => {
    const url = buildWhatsAppUrl("5511999999999", "Olá técnico\nOS: 1");
    expect(url).toContain("https://wa.me/5511999999999?text=");
    expect(url).toContain(encodeURIComponent("Olá técnico\nOS: 1"));
  });

  it("omite campos ausentes em vez de enviar placeholders", () => {
    const message = buildWhatsAppMessage({ ...input, address: undefined, requesterName: undefined, requesterPhone: undefined });
    expect(message).not.toContain("Não informado");
    expect(message).not.toContain("undefined");
    expect(message).toContain("Agendamento:");
  });
});
