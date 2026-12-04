import { describe, expect, it } from "vitest";
import { formatMeasurementCompetence } from "@/lib/field-service/measurement-format";

describe("formatação da competência do BM", () => {
  it("aceita tanto mês quanto data mensal", () => {
    expect(formatMeasurementCompetence("2026-11")).toBe("novembro de 2026");
    expect(formatMeasurementCompetence("2026-11-01")).toBe("novembro de 2026");
  });

  it("não exibe Invalid Date para valor ausente ou inválido", () => {
    expect(formatMeasurementCompetence(null)).toBe("—");
    expect(formatMeasurementCompetence("2026-13")).toBe("2026-13");
    expect(formatMeasurementCompetence("competencia desconhecida")).toBe("competencia desconhecida");
  });
});
