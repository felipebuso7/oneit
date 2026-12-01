import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("checkout geolocation trigger", () => {
  it("prioritizes a newly written checkout timestamp over the existing check-in", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201130000_fix_checkout_location_trigger.sql", "utf8");
    expect(sql).toContain("new.checked_out_at is not null");
    expect(sql).toContain("old.checked_out_at is distinct from new.checked_out_at");
    expect(sql).toContain("kind := 'CHECK_OUT'");
    expect(sql).toContain("kind := 'CHECK_IN'");
  });
});
