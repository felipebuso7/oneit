import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("validade do acesso externo por ciclo de vida", () => {
  it("não usa TTL fixo e bloqueia apenas revogação/estado terminal", () => {
    const sql = readFileSync("supabase/migrations/20261129100000_partner_access_lifecycle_validity.sql", "utf8");
    expect(sql).toContain("'infinity'::timestamptz");
    expect(sql).toContain("order_status in ('COMPLETED','VALIDATED','CANCELLED')");
    expect(sql).toContain("access_record.revoked_at is not null");
    expect(sql).not.toContain("expires_at <= clock_timestamp()");
  });
});
