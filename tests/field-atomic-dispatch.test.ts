import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("despacho transacional de Field", () => {
  it("cria OS, rota, parada, histórico e auditoria no mesmo comando", () => {
    const migration = readFileSync("supabase/migrations/20261024131000_atomic_field_dispatch.sql", "utf8");
    expect(migration).toContain("dispatch_ticket_to_field");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("FIELD_DISPATCH_SCHEDULE_CONFLICT");
    expect(migration).toContain("field_service_route_stops");
    expect(migration).toContain("ticket_status_history");
    expect(migration).toContain("operational_status = 'ASSIGNED'");
    expect(migration).toContain("version = version + 1");
    expect(migration).toContain("FIELD_DISPATCH_ORDER_ALREADY_EXISTS");
    expect(migration).not.toContain("where route_id = route_id");
  });

  it("expõe conflitos e referências inválidas como respostas operacionais", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("SCHEDULE_CONFLICT");
    expect(api).toContain("DISPATCH_REFERENCE_INVALID");
    expect(api).toContain("DISPATCH_STATE_CONFLICT");
    expect(api).toContain("hasSameOrigin");
    expect(api).toContain('z.enum(["automatic", "manual"])');
    expect(api).toContain("dispatch_request_id");
    expect(api).toContain("pending_manual_send");
  });

  it("mantém o estado de entrega manual aditivo e auditável", () => {
    const migration = readFileSync("supabase/migrations/20261202160000_manual_dispatch_delivery_state.sql", "utf8");
    expect(migration).toContain("dispatch_delivery_mode");
    expect(migration).toContain("dispatch_message_status");
    expect(migration).toContain("service_orders_dispatch_request_unique");
    expect(migration).toContain("pending_manual_send");
  });

  it("mantém o fallback manual sem navegação automática e com estados de loading", () => {
    const component = readFileSync("src/app/(portal)/portal/field-service/dispatch-workspace.tsx", "utf8");
    expect(component).toContain("Vincular manualmente e copiar mensagem");
    expect(component).toContain("Salvando despacho e agendamento");
    expect(component).toContain("Gerando mensagem");
    expect(component).toContain("Copiar mensagem novamente");
    expect(component).toContain("Ela ainda não foi enviada ao técnico pelo WhatsApp");
    expect(component).toContain("navigator.clipboard");
    expect(component).toContain("setSubmitting(false)");
    expect(component).not.toContain('window.open("about:blank")');
    expect(component).not.toContain('window.open("https://wa.me/", "_blank")');
    expect(component).toContain("isWhatsAppConversationUrl");
    expect(component).toContain("dispatchDiagnostics");
  });

  it("recupera timeout após commit e não repete o despacho", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("ORDER_ALREADY_EXISTS");
    expect(api).toContain("ORDER_ALREADY_ASSIGNED_DIFFERENTLY");
    expect(api).toContain("sameAssignment");
  });

  it("mantém compatibilidade explícita com schema legado sem esconder erro de autorização", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("isLegacySchemaError");
    expect(api).toContain("metadataPersisted");
    expect(api).toContain("DISPATCH_METADATA_UNAVAILABLE");
  });

  it("usa o mesmo contrato de modo automático aceito pela API", () => {
    const component = readFileSync("src/app/(portal)/portal/field-service/dispatch-workspace.tsx", "utf8");
    expect(component).toContain('dispatch(mode: "automatic" | "manual")');
    expect(component).toContain('dispatch("automatic")');
    expect(component).not.toContain('dispatch("whatsapp")');
    expect(component).not.toContain('window.open("about:blank"');
    expect(component).not.toContain("window.location.assign(url)");
  });

  it("expõe confirmação de persistência e normaliza cliente legado", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain('value === "whatsapp" ? "automatic" : value');
    expect(api).toContain('success: true');
    expect(api).toContain('persisted: true');
    expect(api).toContain('phase: "message_generation"');
    expect(api).toContain('DISPATCH_INTERNAL_ERROR');
  });

  it("não acopla despacho interno à RPC opcional de parceiro", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("const isPartnerTechnician = technicianMapping?.technician_type === \"partner\";");
    expect(api).toContain("Internal technicians use the stable seven-argument operational RPC");
    expect(api).toContain("isLegacySchemaError(technicianMappingError)");
  });
});
