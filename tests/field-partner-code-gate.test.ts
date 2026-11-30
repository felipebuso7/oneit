import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("acesso externo por link seguro", () => {
  it("não exibe campo nem solicita digitação de código", () => {
    const source = readFileSync("src/components/field-service/partner-code-gate.tsx", "utf8");
    expect(source).toContain("Nenhum código adicional é necessário");
    expect(source).not.toContain("Código temporário");
    expect(source).not.toContain("setCode");
    expect(source).not.toContain("inputMode=\"numeric\"");
    expect(source).toContain("/^\\d{6}$/");
    expect(source).toContain("/api/field-service/partner/context");
    expect(source).toContain('sessionStorage.setItem("oneit.partner.access.v1"');
    expect(source).toContain('router.replace("/field-service/partner")');
  });
});
