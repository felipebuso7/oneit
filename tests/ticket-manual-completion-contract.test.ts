import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261207170000_manual_field_completion.sql", "utf8");
const route = "src/app/(portal)/portal/tickets/[id]/manual-completion/";
const action = readFileSync(route + "actions.ts", "utf8");
const form = readFileSync(route + "completion-form.tsx", "utf8");

describe("conclusão manual de chamado", () => {
  it("reserva uma submissão por OS e controla alterações concorrentes no banco", () => {
    expect(sql).toMatch(/create unique index one_manual_submission_per_order/);
    expect(sql).toMatch(/from public\.tickets where id=target_ticket_id for update/);
    expect(sql).toContain("ticket.version is distinct from expected_version");
    expect(sql).toContain("ticket.administrative_status='CLOSED'");
    expect(form).toContain("locked.current");
  });

  it("confere vínculo com o chamado e autorização na organização", () => {
    expect(sql).toContain("public.has_ticket_management_role(ticket.organization_id)");
    expect(sql).toContain("ticket_id=ticket.id and organization_id=ticket.organization_id for update");
    expect(sql).toContain("ps.organization_id = new.organization_id");
    expect(sql).toContain("owner_id=actor::text");
  });

  it("usa materiais da LPU e encaminha para validação sem lançar faturamento", () => {
    expect(sql).toContain("catalog.unit is distinct from item->>'unit'");
    expect(sql).toContain("insert into public.service_order_material_usages");
    expect(sql).toContain("administrative_status='AWAITING_REVIEW'");
    expect(sql).toContain("insert into public.field_service_review_queue");
    expect(sql).not.toMatch(/insert into public\.(measurement|field_service_order_lpu_lines)/);
    expect(sql).not.toMatch(/set[^;]*servicenow_number\s*=/i);
  });

  it("exige revisão e valida tipo e tamanho das fotos no servidor", () => {
    expect(action).toContain('form.get("confirmed") !== "yes"');
    expect(action).toContain("photo.size > 4194304");
    expect(action).toContain('"image/webp"');
    expect(form).toContain("Revisão da conclusão");
    expect(form).toContain("Não foi possível confirmar a conclusão");
  });
});
