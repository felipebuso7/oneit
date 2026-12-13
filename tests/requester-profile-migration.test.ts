import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../supabase/migrations/20261213180000_requester_profile_update_rpc.sql", import.meta.url),
  "utf8",
);

describe("requester profile persistence migration", () => {
  it("defines the update RPC with canonical location UUID and server-side scope checks", () => {
    expect(migration).toContain("public.update_collaborator_profile(");
    expect(migration).toContain("target_location_id uuid");
    expect(migration).toMatch(/location_id\s*=\s*target_location_id/i);
    expect(migration).toContain("public.has_organization_role");
    expect(migration).toContain("COLLABORATOR_INVALID_LOCATION");
    expect(migration).toContain("l.customer_id = target_customer_id");
    expect(migration).toMatch(/location_id['"],\s*target_location_id/i);
    expect(migration).toContain("to authenticated");
  });

  it("does not include physical deletion or destructive schema operations", () => {
    expect(migration).not.toMatch(/\bdelete\s+from\b/i);
    expect(migration).not.toMatch(/\b(drop|truncate)\s+(table|function|policy|trigger)\b/i);
  });
});
