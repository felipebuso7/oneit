import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { findAuthUserByEmail } from "@/lib/technicians/auth-directory";

type AdminClient = SupabaseClient;

export async function resolveOrInviteTechnicianIdentity(
  admin: AdminClient,
  email: string,
): Promise<{ userId: string; invitationSent: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  const findUser = () => findAuthUserByEmail(normalizedEmail, async (page, perPage) => {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    return {
      users: (data?.users ?? []).map((user) => ({
        id: user.id,
        email: user.email ?? null,
        emailConfirmedAt: user.email_confirmed_at ?? null,
      })),
      errorCode: error?.code ?? (error ? "AUTH_DIRECTORY_ERROR" : undefined),
    };
  });
  const redirectTo = process.env.ONEIT_APP_URL
    ? new URL("/auth/confirm?next=%2Freset-password", process.env.ONEIT_APP_URL).toString()
    : undefined;
  const resendInvitation = async () => {
    const { error } = await admin.auth.resend({
      type: "signup",
      email: normalizedEmail,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (error) throw new Error("TECHNICIAN_INVITE_RESEND_FAILED");
  };

  const existing = await findUser();
  if (existing) {
    if (!existing.emailConfirmedAt) {
      await resendInvitation();
      return { userId: existing.id, invitationSent: true };
    }
    return { userId: existing.id, invitationSent: false };
  }

  const { data, error } = await admin.auth.admin.inviteUserByEmail(normalizedEmail, { redirectTo });
  if (error || !data.user) {
    // A concurrent invite may have created the Auth identity after the lookup.
    const racedIdentity = await findUser();
    if (racedIdentity?.emailConfirmedAt) return { userId: racedIdentity.id, invitationSent: false };
    if (racedIdentity) {
      await resendInvitation();
      return { userId: racedIdentity.id, invitationSent: true };
    }
    throw new Error("TECHNICIAN_INVITE_FAILED");
  }
  return { userId: data.user.id, invitationSent: true };
}

export async function linkTechnicianIdentity(
  admin: AdminClient,
  values: { technicianId: string; authUserId: string; actorId: string },
): Promise<void> {
  const { data, error } = await admin.rpc("provision_technician_portal_access", {
    target_technician_id: values.technicianId,
    target_auth_user_id: values.authUserId,
    target_actor_id: values.actorId,
  });
  if (error) {
    console.error("[technician-access] provision RPC failed", {
      technicianId: values.technicianId,
      code: error.code ?? "UNKNOWN",
    });
    throw new Error(error.code ?? "TECHNICIAN_ACCESS_PROVISION_FAILED");
  }
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  if (rows.length !== 1 || rows[0]?.technician_id !== values.technicianId || rows[0]?.user_id !== values.authUserId) {
    throw new Error("TECHNICIAN_ACCESS_LINK_NOT_CONFIRMED");
  }
}
