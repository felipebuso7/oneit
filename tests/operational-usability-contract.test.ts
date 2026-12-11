import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("contratos de interface dos fluxos operacionais", () => {
  it("exige a referência e a data ServiceNow antes da escolha de serviço", () => {
    const source = read("src/components/tickets/ticket-create-flow.tsx");
    expect(source).toContain("disabled={!servicenowNumber.trim() || !servicenowOpenedAt}");
    expect(source).toContain("trigger?.focus()");
    expect(source).toContain("action={createTicket}");
  });

  it("mantém a comunicação separada da confirmação da visita salva", () => {
    const source = read("src/app/(portal)/portal/field-service/dispatch-workspace.tsx");
    expect(source).toContain("o envio só será considerado concluído após confirmação no WhatsApp");
    expect(source).toContain("O técnico não possui telefone válido para WhatsApp");
    expect(source).toContain("Abrir WhatsApp");
    expect(source).toContain("Copiar mensagem");
  });

  it("mantém apenas a atualização da barra de filtros e preserva o recorte na URL", () => {
    const page = read("src/app/(portal)/portal/dashboard/page.tsx");
    const filters = read("src/app/(portal)/portal/dashboard/filter-form.tsx");
    expect(page).not.toContain(">Atualizar dados</a>");
    expect(filters).toContain('aria-label="Atualizar dashboard"');
    expect(filters).toContain("Object.entries(params)");
  });
});
