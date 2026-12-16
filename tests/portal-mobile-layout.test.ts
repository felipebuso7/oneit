import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("mantém grupos identificáveis e uma versão compacta na barra móvel", () => {
  const source = readFileSync("src/components/portal-sidebar-light.tsx", "utf8");
  expect(source).toContain("aria-label={group.title}");
  expect(source).toContain("max-md:[&>span]:sr-only");
  expect(source).toContain("Copiar identificador da versão");
});

it("permite quebra de identificadores e limita os filtros de RTO no celular", () => {
  const source = readFileSync("src/app/(portal)/portal/field-service-reports/page.tsx", "utf8");
  expect(source).toContain("[overflow-wrap:anywhere]");
  expect(source).toContain("[&_input]:min-w-0");
});
