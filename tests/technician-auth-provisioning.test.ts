import { afterEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

vi.mock("server-only", () => ({}));

import { findAuthUserByEmail } from "@/lib/technicians/auth-directory";
import { linkTechnicianIdentity, resolveOrInviteTechnicianIdentity } from "@/lib/technicians/provision-access";
import { isTechnicianOnlyRoleSet } from "@/lib/auth/roles";
import type { SupabaseClient } from "@supabase/supabase-js";

const migrationPath = path.join(process.cwd(), "supabase/migrations/20261214190000_technician_portal_auth_scope.sql");

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("provisionamento do acesso de técnicos", () => {
  it("procura e-mail exato sem diferenciar maiúsculas e pagina a lista do Auth", async () => {
    const listPage = vi.fn()
      .mockResolvedValueOnce({ users: Array.from({ length: 1000 }, (_, index) => ({ id: `u${index}`, email: `user${index}@example.com`, emailConfirmedAt: null })) })
      .mockResolvedValueOnce({ users: [{ id: "eder-auth-id", email: "Eder.Moreno@Servicia.com.br", emailConfirmedAt: "2026-12-14" }] });
    await expect(findAuthUserByEmail(" eder.moreno@servicia.com.br ", listPage)).resolves.toMatchObject({ id: "eder-auth-id" });
    expect(listPage).toHaveBeenNthCalledWith(2, 2, 1000);
  });

  it("falha fechada se não consegue consultar o diretório Auth", async () => {
    await expect(findAuthUserByEmail("eder@servicia.com.br", async () => ({ users: [], errorCode: "AUTH_ERROR" })))
      .rejects.toThrow("AUTH_DIRECTORY_LOOKUP_FAILED");
  });

  it("convida conta nova com redirect para o fluxo seguro de confirmação", async () => {
    vi.stubEnv("ONEIT_APP_URL", "https://www.oneit.tec.br/base");
    const admin = {
      auth: {
        admin: {
          listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
          inviteUserByEmail: vi.fn().mockResolvedValue({ data: { user: { id: "new-auth-id" } }, error: null }),
        },
        resend: vi.fn(),
      },
      rpc: vi.fn(),
    } as unknown as SupabaseClient;

    await expect(resolveOrInviteTechnicianIdentity(admin, " EDER.MORENO@SERVICIA.COM.BR "))
      .resolves.toEqual({ userId: "new-auth-id", invitationSent: true });
    expect(admin.auth.admin.inviteUserByEmail).toHaveBeenCalledWith("eder.moreno@servicia.com.br", {
      redirectTo: "https://www.oneit.tec.br/auth/confirm?next=%2Freset-password",
    });
  });

  it("reutiliza usuário confirmado existente e não envia convite duplicado", async () => {
    const inviteUserByEmail = vi.fn();
    const admin = {
      auth: {
        admin: {
          listUsers: vi.fn().mockResolvedValue({ data: { users: [{ id: "existing-auth-id", email: "eder@servicia.com.br", email_confirmed_at: "2026-12-14" }] }, error: null }),
          inviteUserByEmail,
        },
        resend: vi.fn(),
      },
      rpc: vi.fn(),
    } as unknown as SupabaseClient;

    await expect(resolveOrInviteTechnicianIdentity(admin, "eder@servicia.com.br"))
      .resolves.toEqual({ userId: "existing-auth-id", invitationSent: false });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("reenvia o convite para identidade não confirmada sem criar uma segunda conta", async () => {
    const resend = vi.fn().mockResolvedValue({ error: null });
    const inviteUserByEmail = vi.fn();
    const admin = {
      auth: {
        admin: {
          listUsers: vi.fn().mockResolvedValue({ data: { users: [{ id: "pending-auth-id", email: "eder@servicia.com.br", email_confirmed_at: null }] }, error: null }),
          inviteUserByEmail,
        },
        resend,
      },
      rpc: vi.fn(),
    } as unknown as SupabaseClient;
    await expect(resolveOrInviteTechnicianIdentity(admin, "eder@servicia.com.br"))
      .resolves.toEqual({ userId: "pending-auth-id", invitationSent: true });
    expect(resend).toHaveBeenCalledWith({ type: "signup", email: "eder@servicia.com.br", options: undefined });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("confirma por RPC que o vínculo retornado é exatamente o técnico e usuário solicitados", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: [{ technician_id: "tech-id", user_id: "auth-id" }], error: null }) } as unknown as SupabaseClient;
    await linkTechnicianIdentity(admin, { technicianId: "tech-id", authUserId: "auth-id", actorId: "admin-id" });
    expect(admin.rpc).toHaveBeenCalledWith("provision_technician_portal_access", {
      target_technician_id: "tech-id", target_auth_user_id: "auth-id", target_actor_id: "admin-id",
    });
  });

  it("não libera diretório organizacional para perfil somente de técnico", () => {
    expect(isTechnicianOnlyRoleSet(["TECHNICIAN"])).toBe(true);
    expect(isTechnicianOnlyRoleSet(["TECHNICIAN", "ORG_ADMIN"])).toBe(false);
    expect(isTechnicianOnlyRoleSet([])).toBe(false);
  });

  it("migration limita leitura de membro e cria vínculo tenant-scoped, auditado e server-only", async () => {
    const sql = await readFile(migrationPath, "utf8");
    expect(sql).toContain("role_record.role <> 'TECHNICIAN'");
    expect(sql).toContain("public.provision_technician_portal_access(");
    expect(sql).toContain("target_actor_id");
    expect(sql).toContain("TECHNICIAN_AUTH_EMAIL_MISMATCH");
    expect(sql).toContain("TECHNICIAN_AUTH_ROLE_CONFLICT");
    expect(sql).toContain("TECHNICIAN_PORTAL_ACCESS_PROVISIONED");
    expect(sql).toContain("#variable_conflict use_column");
    expect(sql).toContain("from public, anon, authenticated");
    expect(sql).toContain("to service_role");
    expect(sql).toContain("public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)");
  });

  it("callback valida convites Supabase e leva o usuário à definição da própria senha", async () => {
    const callback = await readFile(path.join(process.cwd(), "src/app/auth/confirm/route.ts"), "utf8");
    const provision = await readFile(path.join(process.cwd(), "src/lib/technicians/provision-access.ts"), "utf8");
    expect(callback).toContain('searchParams.get("token_hash")');
    expect(callback).toContain('tokenType !== "invite"');
    expect(callback).toContain('verifyOtp({ token_hash: tokenHash, type: "invite" })');
    expect(provision).toContain("/auth/confirm?next=%2Freset-password");
  });
});
