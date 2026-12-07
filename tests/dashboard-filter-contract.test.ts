import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/app/(portal)/portal/dashboard/filter-form.tsx", "utf8");

describe("filtro compacto do dashboard", () => {
  it("mantém a competência visível e recolhe os filtros avançados", () => {
    expect(source).toContain('type="month" name="competency"');
    expect(source).toContain('aria-label="Abrir filtros"');
    expect(source).toContain('aria-controls="dashboard-advanced-filters"');
    expect(source).toContain('role="region" aria-label="Filtros avançados"');
    expect(source).toContain('hidden={!open}');
    expect(source).toContain('monthLabel(params.competency)');
    expect(source).toContain('Todo o período');
  });

  it("oferece fechamento acessível, aplicar e limpar sem alterar o contrato GET", () => {
    expect(source).toContain('event.key === "Escape"');
    expect(source).toContain('type="submit">Aplicar filtros');
    expect(source).toContain('href="/portal">Limpar filtros');
    expect(source).toContain('name="locationId"');
    expect(source).toContain('name="technicianId"');
    expect(source).toContain('name="status"');
  });

  it("bloqueia períodos inválidos e mantém a atualização baseada nos filtros aplicados", () => {
    expect(source).toContain('onSubmit={validatePeriod}');
    expect(source).toContain('from > to');
    expect(source).toContain('event.preventDefault()');
    expect(source).toContain('role="alert"');
    expect(source).toContain('Object.entries(params)');
    expect(source).toContain('aria-label="Atualizar dashboard"');
  });
});
