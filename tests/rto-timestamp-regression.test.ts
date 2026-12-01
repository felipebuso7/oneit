import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("RTO timeline timestamp contract", () => {
  it("uses occurred_at for service order events", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201160000_fix_rto_event_timestamp.sql", "utf8");
    expect(sql).toContain("min(occurred_at)");
    expect(sql).not.toMatch(/from public\\.service_order_events[^;]*created_at/);
  });
});
