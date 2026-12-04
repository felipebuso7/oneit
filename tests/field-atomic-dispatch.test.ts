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

  it("mantém as sobrecargas públicas sem ambiguidade interna", () => {
    const migration = readFileSync("supabase/migrations/20261204150000_fix_dispatch_rpc_overload_ambiguity.sql", "utf8");
    expect(migration).toContain("dispatch_ticket_to_field_base");
    expect(migration).toContain("rename to dispatch_ticket_to_field_base");
    expect(migration).toContain("from public.dispatch_ticket_to_field_base(");
  });

  it("expõe conflitos e referências inválidas como respostas operacionais", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(api).toContain("createTechnicianDispatch");
    expect(domain).toContain("SCHEDULE_CONFLICT");
    expect(domain).toContain("DISPATCH_REFERENCE_INVALID");
    expect(domain).toContain("DISPATCH_STATE_CONFLICT");
    expect(api).toContain("hasSameOrigin");
    expect(api).toContain('z.enum(["automatic", "manual"])');
    expect(domain).toContain("dispatch_request_id");
    expect(domain).toContain("pending_manual_send");
  });

  it("mantém o estado de entrega manual aditivo e auditável", () => {
    const migration = readFileSync("supabase/migrations/20261202160000_manual_dispatch_delivery_state.sql", "utf8");
    expect(migration).toContain("dispatch_delivery_mode");
    expect(migration).toContain("dispatch_message_status");
    expect(migration).toContain("service_orders_dispatch_request_unique");
    expect(migration).toContain("pending_manual_send");
  });

  it("usa um comando central transacional para os modos automático e manual", () => {
    const migration = readFileSync("supabase/migrations/20261203100000_create_technician_dispatch_v2.sql", "utf8");
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(migration).toContain("create_technician_dispatch");
    expect(migration).toContain("target_delivery_mode");
    expect(migration).toContain("target_dispatch_request_id");
    expect(migration).toContain("FIELD_DISPATCH_ORDER_ALREADY_EXISTS");
    expect(migration).toContain("dispatch_message_status");
    expect(domain).toContain('supabase.rpc("create_technician_dispatch"');
    expect(domain).toContain("success: true");
    expect(domain).toContain("messageCopiedByServer: false");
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
    expect(component).toContain('"validating"');
    expect(component).toContain('"persisting"');
    expect(component).toContain('"preparing_message"');
    expect(component).toContain('"popup_blocked"');
    expect(component).toContain('!dispatchId || !scheduleId');
    expect(component).toContain("CLIPBOARD_UNAVAILABLE");
    expect(component).toContain("INVALID_ERROR_RESPONSE");
  });

  it("recupera timeout após commit e não repete o despacho", () => {
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    const migration = readFileSync("supabase/migrations/20261203100000_create_technician_dispatch_v2.sql", "utf8");
    expect(domain).toContain("alreadyPersisted");
    expect(migration).toContain("target_dispatch_request_id");
    expect(migration).toContain("FIELD_DISPATCH_ORDER_ALREADY_EXISTS");
  });

  it("mantém compatibilidade explícita com schema legado sem esconder erro de autorização", () => {
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(domain).toContain("isLegacySchemaError");
    expect(domain).toContain("DISPATCH_SCHEMA_UNAVAILABLE");
    expect(domain).toContain("DISPATCH_RLS_DENIED");
    expect(domain).toContain("metadataPersisted");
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
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(api).toContain('value === "whatsapp" ? "automatic" : value');
    expect(api).toContain("Response.json(outcome");
    expect(domain).toContain('persisted: true');
    expect(domain).toContain('"message_generation_failed"');
    expect(api).toContain('DISPATCH_INTERNAL_ERROR');
  });

  it("não acopla despacho interno à RPC opcional de parceiro", () => {
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(domain).toContain("const isPartner = mapping?.technician_type === \"partner\";");
    expect(domain).toContain("target_partner_whatsapp");
    expect(domain).toContain("create_technician_dispatch");
  });

  it("mantém despacho interno quando a sobrecarga parceira ainda não foi instalada", () => {
    const migration = readFileSync("supabase/migrations/20261203130000_technician_dispatch_rpc_compat.sql", "utf8");
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(migration).toContain("to_regprocedure('public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text)')");
    expect(migration).toContain("target_partner_whatsapp is not null or target_partner_order_number is not null");
    expect(migration).toContain("dispatch_ticket_to_field($1,$2,$3,$4,$5,$6,$7)");
    expect(api).toContain("requestId: z.string().uuid().optional()");
  });

  it("mantém o contrato backend unificado e desacopla persistência da mensagem", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(api).toContain("if (!outcome.success)");
    expect(api).toContain("message:");
    expect(api).toContain("details:");
    expect(api).toContain("parsed.error.issues");
    expect(domain).not.toContain("if (!message.ok)");
    expect(domain).not.toContain("ok: true");
    expect(domain).not.toContain("ok: false");
    expect(domain).toContain('messageStatus: "message_generation_failed"');
    expect(domain).toContain("technicianId: input.technicianId");
  });

  it("resolve a sobrecarga RPC sem ambiguidade e retorna IDs persistidos", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(api).toContain("createTechnicianDispatch");
    expect(domain).toContain('context.supabase.rpc("create_technician_dispatch"');
    expect(domain).toContain("target_partner_whatsapp");
    expect(domain).toContain("success: true");
    expect(domain).toContain("persisted: true");
    expect(domain).toContain("dispatchId: dispatch.service_order_id");
    expect(domain).toContain("scheduleId: dispatch.route_stop_id");
  });

  it("expõe correlação e valida o mapeamento administrativo quando a persistência falha", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("crypto.randomUUID()");
    expect(api).toContain("X-Request-Id");
    expect(api).toContain("phase");
    expect(api).toContain("details");
    const domain = readFileSync("src/domain/field-service/technician-dispatch.ts", "utf8");
    expect(domain).toContain('.from("field_service_technicians")');
    expect(domain).toContain("mappingError");
  });
});
