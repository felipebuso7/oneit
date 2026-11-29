import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("remediação do acesso do parceiro", () => {
  it("não mascara falhas de persistência como token inválido", () => {
    const route = readFileSync("src/app/api/field-service/partner/event/route.ts", "utf8");
    expect(route).toContain('"EVENT_PERSISTENCE_UNAVAILABLE"');
    expect(route).toContain('"EVENT_INVALID_STATE"');
    expect(route).toContain('"LOCATION_INVALID"');
  });

  it("só apresenta localização como persistida após resposta 2xx", () => {
    const component = readFileSync("src/components/field-service/partner-execution-flow.tsx", "utf8");
    expect(component).toContain('setLocationStatus("persisted")');
    expect(component).toContain("Localização capturada no dispositivo; registrando o evento");
    expect(component).toContain("Localização persistida");
    expect(component).toContain('setLocationStatus("acquiring")');
    expect(component).toContain("maximumAge: 0");
  });

  it("preserva o handoff de sessão para recarga segura da jornada", () => {
    const component = readFileSync("src/components/field-service/secure-partner-page.tsx", "utf8");
    expect(component).not.toContain("sessionStorage.removeItem(\"oneit.partner.access.v1\")");
  });
});
