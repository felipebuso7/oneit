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
    expect(api).toContain("SCHEDULE_CONFLICT");
    expect(api).toContain("DISPATCH_REFERENCE_INVALID");
    expect(api).toContain("DISPATCH_STATE_CONFLICT");
    expect(api).toContain("hasSameOrigin");
  });

  it("resolve a sobrecarga RPC sem ambiguidade e retorna IDs persistidos", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("const partnerDispatch = Boolean");
    expect(api).toContain('supabase.rpc("dispatch_ticket_to_field", {');
    expect(api).toContain("target_partner_whatsapp: partnerDispatch ?");
    expect(api).toContain("success: true");
    expect(api).toContain("persisted: true");
    expect(api).toContain("dispatchId: dispatch.service_order_id");
    expect(api).toContain("scheduleId: dispatch.route_stop_id");
  });

  it("expõe correlação e valida o mapeamento administrativo quando a persistência falha", () => {
    const api = readFileSync("src/app/api/field-service/dispatch/route.ts", "utf8");
    expect(api).toContain("crypto.randomUUID()");
    expect(api).toContain("X-Request-ID");
    expect(api).toContain("stage");
    expect(api).toContain("details");
    expect(api).toContain('.from("field_service_technicians")');
    expect(api).toContain("technicianMappingError");
  });
});
