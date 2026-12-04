import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("proteção de cobrança definitiva do BM", () => {
  it("serializa e bloqueia a mesma OS após o fechamento", () => {
    const sql = readFileSync("supabase/migrations/20261204130000_measurement_closed_ticket_guard.sql", "utf8");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("existing_period.status = 'CLOSED'");
    expect(sql).toContain("measurement_ticket_already_closed");
    expect(sql).toContain("before insert on public.measurement_sheet_lines");
  });
});
