import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("deslocamento do técnico parceiro", () => {
  it("expõe a sequência aceite, deslocamento, chegada, execução e checkout", () => {
    const component = readFileSync("src/components/field-service/partner-execution-flow.tsx", "utf8");
    expect(component).toContain('"ACCEPT"');
    expect(component).toContain("Aceitar o chamado");
    expect(component).toContain('"TRAVEL_STARTED"');
    expect(component).toContain("Iniciar deslocamento");
    expect(component).toContain("Realizar check-in de chegada");
    expect(component).toContain("Fazer checkout e enviar para validação");
    expect(component).toContain("Etapa 1 de 5 · aceitar visita");
    expect(component).toContain("pelo menos 10 caracteres");
    expect(component).toContain('event === "SUBMIT" || event === "CHECK_OUT"');
    expect(component).toContain('payload?.context?.status === "IN_SERVICE" || payload?.context?.status === "COMPLETED"');
    expect(component).toContain("Jornada do atendimento");
    expect(component).toContain('"Deslocamento"');
    expect(component).toContain('"Chegada e início"');
    expect(component).toContain("Pendências para salvar");
    expect(component).toContain("Relatório com pelo menos 10 caracteres");
    expect(component).toContain('"3 fotos"');
    expect(component).toContain('evidence.length < 3');
    expect(component).toContain('/oneit-logo-field.png');
    expect(component).toContain('/servicia-logo.png');
  });

  it("usa uma transação única para chegada e início do atendimento", () => {
    const route = readFileSync("src/app/api/field-service/partner/event/route.ts", "utf8");
    const migration = readFileSync("supabase/migrations/20261126210000_persist_partner_travel_location.sql", "utf8");
    expect(route).toContain('"submit_partner_service_order_event"');
    expect(route).toContain("latitude: z.number().finite().min(-90).max(90)");
    expect(route).toContain("longitude: z.number().finite().min(-180).max(180)");
    expect(migration).toContain("'CHECK_IN'");
    expect(migration).toContain("'SERVICE_STARTED'");
    expect(migration).toContain("status = 'CHECKED_IN'");
  });

  it("impõe a sequência no banco", () => {
    const migration = readFileSync("supabase/migrations/20261024133000_partner_submission_completion_guard.sql", "utf8");
    expect(migration).toContain("target_event = 'TRAVEL_STARTED'");
    expect(migration).toContain("order_record.status <> 'DISPATCHED'");
    expect(migration).toContain("order_record.status <> 'TRAVELING'");
    expect(migration).toContain("'TRAVELING'");
    expect(migration).toContain("target_event = 'SUBMIT'");
    expect(migration).toContain("PARTNER_SUBMISSION_REQUIRED");
    expect(migration).toContain("target_event not in ('TRAVEL_STARTED','CHECK_IN','CHECK_OUT','SUBMIT')");
    expect(migration).toContain("status = 'COMPLETED'");
  });

  it("persiste a localização capturada ao iniciar o deslocamento", () => {
    const migration = readFileSync("supabase/migrations/20261126210000_persist_partner_travel_location.sql", "utf8");
    expect(migration).toContain("'location',coalesce(target_location, '{}'::jsonb)");
    expect(migration).toContain("status = 'TRAVELING'");
    expect(migration).toContain("target_event = 'TRAVEL_STARTED'");
  });
});
