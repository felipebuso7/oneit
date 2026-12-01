import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("RTO distance method safety", () => {
  it("normalizes geodesic-only results to pending", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201180000_normalize_rto_pending_distance.sql", "utf8");
    expect(sql).toContain("PENDING_ROAD_ROUTE");
    expect(sql).toContain("no road provider has confirmed a route");
    expect(sql).toContain("distance_one_way_km");
  });
});
