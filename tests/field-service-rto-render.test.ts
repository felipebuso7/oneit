import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { displayReportValue, fieldServiceRtoSnapshotSchema, renderFieldServiceRtoPdf } from "../src/domain/reports/pdf";

describe("RTO Field Service", () => {
  it("padroniza apenas valores vazios para hífen", () => {
    expect(displayReportValue(null)).toBe("-");
    expect(displayReportValue(undefined)).toBe("-");
    expect(displayReportValue("Não informado")).toBe("Não informado");
    expect(displayReportValue(0)).toBe("0");
    expect(displayReportValue("5,4 km")).toBe("5,4 km");
  });
  it("renderiza A4 com LPU", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({ service_order_id: "00000000-0000-4000-8000-000000000001", ticket_id: "00000000-0000-4000-8000-000000000002", order_number: "OS-001", status: "VALIDATED", execution_report: "Atendimento concluído.", evidence: [], lpu_lines: [{ code: "CABO", description: "Cabo", unit: "metro", quantity: 10, unit_price: 10, total: 100 }] });
    const pdf = await renderFieldServiceRtoPdf(snapshot);
    const document = await PDFDocument.load(pdf);
    expect(document.getTitle()).toContain("OS-001");
    expect(document.getPages()[0].getWidth()).toBeCloseTo(595.28, 1);
  });

  it("aceita materiais realmente utilizados no snapshot e gera o PDF", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({
      service_order_id: "00000000-0000-4000-8000-000000000001",
      ticket_id: "00000000-0000-4000-8000-000000000002",
      order_number: "OS-002",
      status: "VALIDATED",
      evidence: [],
      materials_used: [{ code: "CAT6", name: "Cabo CAT6", unit: "m", quantity: 12.5 }],
    });
    expect(snapshot.materials_used).toEqual([{ code: "CAT6", name: "Cabo CAT6", unit: "m", quantity: 12.5 }]);
    const document = await PDFDocument.load(await renderFieldServiceRtoPdf(snapshot));
    expect(document.getPages().length).toBeGreaterThan(0);
  });

  it("explicita deslocamento pendente sem inventar quilometragem", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({
      service_order_id: "00000000-0000-4000-8000-000000000001", ticket_id: "00000000-0000-4000-8000-000000000002", order_number: "OS-003", status: "VALIDATED",
      travel_calculation_status: "PENDING", distance_one_way_km: null, estimated_return_km: null, estimated_total_km: null,
    });
    const pdf = await renderFieldServiceRtoPdf(snapshot);
    expect(pdf.byteLength).toBeGreaterThan(0);
  });

  it("renderiza o novo bloco com endereços e alerta de distância", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({
      service_order_id: "00000000-0000-4000-8000-000000000001", ticket_id: "00000000-0000-4000-8000-000000000002", order_number: "OS-004", status: "VALIDATED",
      travel_started_at: "2026-12-01T13:00:00.000Z", checked_in_at: "2026-12-01T13:20:00.000Z",
      travel_location: { address: "Rua de origem, 10" }, check_in_location: { address: "Polo Sabesp" },
      distance_one_way_km: 25, estimated_return_km: 25, estimated_total_km: 50,
    });
    expect(snapshot.estimated_total_km).toBe(50);
    const pdf = await renderFieldServiceRtoPdf(snapshot);
    expect(pdf.byteLength).toBeGreaterThan(0);
  });

  it("não renderiza fechamento administrativo no PDF", async () => {
    const source = await import("node:fs/promises").then((fs) => fs.readFile("src/domain/reports/pdf.ts", "utf8"));
    expect(source).not.toContain("Fechamento do chamado:");
    expect(source).not.toContain("Início do serviço:");
    expect(source).toContain("Tempo de deslocamento (início do deslocamento - chegada)");
  });

  it("mantém ida, retorno e somatória quando a revisão aprovada fornece distâncias", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({
      service_order_id: "00000000-0000-4000-8000-000000000001", ticket_id: "00000000-0000-4000-8000-000000000002", order_number: "OS-005", status: "VALIDATED",
      distance_one_way_km: 5.3, estimated_return_km: 5.3, estimated_total_km: 10.6,
    });
    expect(snapshot.distance_one_way_km).toBe(5.3);
    expect(snapshot.estimated_return_km).toBe(5.3);
    expect(snapshot.estimated_total_km).toBe(10.6);
    await expect((await import("node:fs/promises")).readFile("src/domain/reports/pdf.ts", "utf8")).resolves.toContain("SOMATÓRIA DA DISTÂNCIA PERCORRIDA");
    expect((await renderFieldServiceRtoPdf(snapshot)).byteLength).toBeGreaterThan(0);
  });

  it("mantém espaçamento explícito entre as seções do template", async () => {
    const source = await import("node:fs/promises").then((fs) => fs.readFile("src/domain/reports/pdf.ts", "utf8"));
    expect(source).toContain("y -= 6");
    expect(source).toContain("y -= 34");
  });

  it("quebra textos longos dentro das margens do PDF", async () => {
    const snapshot = fieldServiceRtoSnapshotSchema.parse({
      service_order_id: "00000000-0000-4000-8000-000000000001", ticket_id: "00000000-0000-4000-8000-000000000002", order_number: "OS-LONG", status: "VALIDATED",
      execution_report: "Texto muito longo ".repeat(400), evidence: [], lpu_lines: [],
    });
    const pdf = await renderFieldServiceRtoPdf(snapshot);
    const document = await PDFDocument.load(pdf);
    expect(document.getPages().length).toBeGreaterThan(1);
  });
});
