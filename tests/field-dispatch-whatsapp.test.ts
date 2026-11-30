import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const dispatchSource = readFileSync(resolve(root, "src/app/demo/field-service/dispatch/page.tsx"), "utf8");
const confirmationSource = readFileSync(resolve(root, "src/app/demo/field-service/dispatch/confirmed/page.tsx"), "utf8");
const productionWorkspace = readFileSync(resolve(root, "src/app/(portal)/portal/field-service/dispatch-workspace.tsx"), "utf8");

describe("despacho com comunicação ao técnico", () => {
  it("preserva o chamado ativo e a confirmação do despacho para o acesso mobile", () => {
    expect(dispatchSource).toContain('"oneit.demo.field-active-ticket"');
    expect(dispatchSource).toContain('"oneit.demo.field-last-dispatch.v1"');
    expect(dispatchSource).toContain('"/demo/field-service/dispatch/confirmed"');
  });

  it("compõe uma mensagem WhatsApp com dados operacionais e o link do técnico", () => {
    expect(confirmationSource).toContain("Nova visita atribuída");
    expect(confirmationSource).toContain("Acesse o link abaixo para iniciar o deslocamento");
    expect(confirmationSource).toContain("https://wa.me/");
    expect(confirmationSource).toContain("Celular do técnico");
    expect(confirmationSource).toContain("Gerar acesso seguro");
    expect(confirmationSource).toContain("/api/field-service/partner/access");
    expect(confirmationSource).toContain("/field-service/partner/access");
    expect(confirmationSource).not.toContain("/demo/field-service/partner/access");
    expect(confirmationSource).toContain('url.hash = `token=${encodeURIComponent(payload.access.token)}`');
    expect(confirmationSource).not.toContain('url.searchParams.set("code", payload.access.code)');
    expect(confirmationSource).toContain("Um novo link invalida o anterior");
    expect(confirmationSource).toContain("recordFieldCommunication");
    expect(confirmationSource).toContain("Mensagem preparada para envio");
    expect(confirmationSource).toContain("whatsappRecipient(phone)");
    expect(confirmationSource).toContain("Reenviar pelo WhatsApp");
    expect(confirmationSource).toContain("Abrir WhatsApp manualmente");
    expect(confirmationSource).toContain("setTechnician");
    expect(confirmationSource).toContain("Informe um celular válido com DDD");
    expect(confirmationSource).toContain("encodeURIComponent(message)");
  });

  it("disponibiliza reenvio para OS já agendada na fila produtiva", () => {
    expect(productionWorkspace).toContain("async function resendOrder(order: Order)");
    expect(productionWorkspace).toContain('"/api/field-service/partner/access"');
    expect(productionWorkspace).toContain("Reenviar pelo WhatsApp");
    expect(productionWorkspace).toContain("order.order_number");
    expect(productionWorkspace).toContain("order.scheduled_at");
    expect(productionWorkspace).toContain("router.refresh()");
  });

  it("preserva revogação do link anterior ao reatribuir", () => {
    const migration = readFileSync(resolve(root, "supabase/migrations/20261024140000_field_redispatch.sql"), "utf8");
    expect(migration).toContain("update public.service_order_partner_accesses set revoked_at");
    expect(migration).toContain("FIELD_REDISPATCHED");
  });
});
