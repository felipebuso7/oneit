import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("road-distance persistence security", () => {
  it("does not expose the billable distance RPC to anon", () => {
    const migration = readFileSync("supabase/migrations/20261201123000_restrict_road_distance_rpc.sql", "utf8");
    expect(migration).toContain("revoke all on function public.record_partner_road_distance");
    expect(migration).toContain("grant execute on function public.record_partner_road_distance");
    expect(migration).toContain("service_role");
  });
});
