import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("RTO location source", () => {
  it("reads check-in and checkout from captured event ledger", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201170000_rto_use_official_location_events.sql", "utf8");
    expect(sql).toContain("event_type='CHECK_IN' and capture_status='CAPTURED'");
    expect(sql).toContain("event_type='CHECK_OUT' and capture_status='CAPTURED'");
    expect(sql).toContain("event_type='TRAVEL_STARTED' and capture_status='CAPTURED'");
  });
});
