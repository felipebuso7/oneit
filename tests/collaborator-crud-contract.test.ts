import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("collaborator CRUD contract", () => {
  it("uses an audited backend function for status and identity changes", () => {
    const migration = readFileSync("supabase/migrations/20261027230000_collaborator_crud.sql", "utf8");
    const actions = readFileSync("src/app/(portal)/portal/collaborators/actions.ts", "utf8");
    expect(migration).toContain("create or replace function public.update_collaborator");
    expect(migration).toContain("COLLABORATOR_UPDATED");
    expect(actions).toContain('supabase.rpc("update_collaborator"');
  });

  it("exposes the edit operation in the collaborators list", () => {
    const page = readFileSync("src/app/(portal)/portal/collaborators/page.tsx", "utf8");
    expect(page).toContain("action={updateCollaboratorProfile}");
    expect(page).toContain("ConfirmDeleteForm");
    expect(page).toContain('value="INACTIVE"');
  });

  it("keeps complete profile updates and deletion protected by server-side RPCs", () => {
    const migration = readFileSync("supabase/migrations/20261202210000_requester_profile_management.sql", "utf8");
    const actions = readFileSync("src/app/(portal)/portal/collaborators/actions.ts", "utf8");
    expect(migration).toContain("create or replace function public.update_collaborator_profile");
    expect(migration).toContain("create or replace function public.delete_collaborator");
    expect(migration).toContain("COLLABORATOR_HAS_LINKS");
    expect(actions).toContain('supabase.rpc("update_collaborator_profile"');
    expect(actions).toContain('supabase.rpc("delete_collaborator"');
  });
});
