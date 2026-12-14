import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { isTechnicianOnlyRoleSet } from "@/lib/auth/roles";
import DashboardPage from "./dashboard/page";

export default async function PortalHomePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { supabase, user } = await requireUser();
  const { data: roles, error } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  if (error) throw new Error("Não foi possível validar o perfil de acesso.");
  if (isTechnicianOnlyRoleSet((roles ?? []).map(({ role }) => role))) redirect("/portal/field");
  return <><DashboardPage searchParams={searchParams} /><div className="mx-auto max-w-7xl px-5 pb-8 sm:px-8"><Link className="text-sm font-semibold text-[#0b4b78] underline-offset-4 hover:underline" href="/portal/field-service">Abrir Agendamento de OS</Link></div></>;
}
