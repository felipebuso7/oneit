import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("RTO operational timeline enrichment", () => {
  it("derives service start from check-in and uses the road metric only when calculated", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201150000_enrich_rto_operational_timeline.sql", "utf8");
    expect(sql).toContain("service_started := coalesce(service_started, check_in)");
    expect(sql).toContain("metric.distance_method = 'ROAD_ROUTE_ESTIMATE'");
    expect(sql).toContain("validation_submitted_at', queue_created");
    expect(sql).toContain("travel_duration_seconds");
  });
});
