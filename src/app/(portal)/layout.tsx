import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { PortalSidebarLight as PortalSidebar } from "@/components/portal-sidebar-light";
import { isSupportedProductionDeploymentMode } from "@/lib/runtime/readiness";
import { readBuildInfo } from "@/lib/runtime/build-info";

const navigation = [
  { title: "Operação", links: [["Dashboard", "/portal"], ["Chamados", "/portal/tickets"], ["Agendamento de OS", "/portal/field-service"], ["Ordens de serviço", "/portal/service-orders"], ["Validação de OS", "/portal/review"], ["Agenda Técnicos", "/portal/scheduling"], ["Rotas planejadas", "/portal/routes"], ["Relatórios", "/portal/reports"], ["RTO Encerrados", "/portal/field-service-reports"]] },
  { title: "Financeiro", links: [["Boletim de medição", "/portal/field-service/finance"]] },
  { title: "Serviços", links: [["Catálogo", "/portal/service-catalog"], ["Cadastro de LPU", "/portal/settings/field-service/lpu"], ["Cadastrar SLA", "/portal/sla"], ["Grupos de suporte", "/portal/support-groups"], ["Escalonamentos", "/portal/escalations"], ["Prioridades", "/portal/priority-matrix"], ["Calendários", "/portal/calendars"]] },
  { title: "Configurações", links: [["Configurações", "/portal/settings"], ["Organizações", "/portal/organizations"], ["Usuários", "/portal/users"], ["Clientes", "/portal/customers"], ["Localidades", "/portal/locations"], ["Técnicos", "/portal/technicians"], ["Contratos", "/portal/contracts"]] },
] as const;

export default async function PortalLayout({ children }: Readonly<{ children: ReactNode }>) {
  // In production the authenticated portal is the operational source of
  // truth. Refuse an unset/legacy deployment mode instead of silently
  // exposing a partially configured runtime that could be mistaken for the
  // real system.
  if (process.env.NODE_ENV === "production" && !isSupportedProductionDeploymentMode(process.env.ONEIT_DEPLOYMENT_MODE)) {
    redirect("/login?error=environment");
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    if (process.env.NODE_ENV !== "production") redirect("/demo");
    redirect("/login?error=environment");
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  return <main className="oneit-portal-shell min-h-screen"><PortalSidebar navigation={navigation} buildInfo={readBuildInfo()} /><section data-oneit-portal-sidebar-offset data-oneit-portal-content className="oneit-portal-content min-h-screen">{children}</section></main>;
}
