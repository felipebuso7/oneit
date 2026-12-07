import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ticketStatusOptions } from "./manual-transition";

export async function loadTicketStatusOptions(supabase: SupabaseClient, userId: string, ticket: {
  id: string;
  organization_id: string;
  operational_status: string;
  administrative_status: string;
}) {
  const [{ data: roles }, { data: profile }, { data: pending }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("organization_id", ticket.organization_id)
      .in("role", ["SUPER_ADMIN", "ORG_ADMIN", "DISPATCHER", "MANAGER"]),
    supabase.from("user_profiles").select("active").eq("id", userId).maybeSingle(),
    supabase.from("ticket_pending_periods").select("pending_status").eq("ticket_id", ticket.id).is("resolved_at", null).maybeSingle(),
  ]);
  return ticketStatusOptions({
    ...ticket,
    can_manage: Boolean(profile?.active && roles?.length),
    is_master: Boolean(roles?.some((role) => role.role === "SUPER_ADMIN")),
    pendingStatus: pending?.pending_status,
  });
}
