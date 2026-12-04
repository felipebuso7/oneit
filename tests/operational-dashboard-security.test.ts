import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/app/(portal)/portal/dashboard/page.tsx", "utf8");

describe("escopo de segurança do dashboard operacional", () => {
  it("deriva usuário, organizações e escopos no servidor", () => {
    expect(source).toContain("requireUser()");
    expect(source).toContain('from("user_roles")');
    expect(source).toContain('from("user_module_access")');
    expect(source).toContain('from("user_location_access_scopes")');
    expect(source).toContain('eq("user_id", user.id)');
    expect(source).toContain('in("organization_id", organizationIds)');
  });

  it("falha fechado para escopos restritos sem relação persistida", () => {
    expect(source).toContain('access.scope === "SELECTED_LOCATIONS"');
    expect(source).toContain('access.scope === "OWN_ASSIGNMENTS"');
    expect(source).toContain("return false;");
    expect(source).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("não aceita organização ou tenant como filtro de entrada", () => {
    expect(source).not.toMatch(/params\.(organization|tenant)Id/);
    expect(source).not.toMatch(/searchParams.*(organization|tenant)/i);
  });
});
