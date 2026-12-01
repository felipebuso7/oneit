"use client";

import { useEffect, useState } from "react";

import { PartnerExecutionFlow } from "@/components/field-service/partner-execution-flow";

type SecureAccess = {
  ticket: string;
  code: string;
  token: string;
  orderId?: string;
  title?: string;
  scheduledAt?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  materials?: Array<{ name: string; quantity: number | string; unit: string }> | null;
  attachments?: Array<{ id?: string; name: string; storagePath: string; mime?: string; size?: number }> | null;
  address?: string;
  technician: string;
  expiresAt: string;
  status?: string;
  accepted?: boolean;
  travel_started_at?: string | null;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  draft?: { execution_report?: string | null; evidence?: unknown; customer_signature_name?: string | null; customer_signature_data_url?: string | null } | null;
};

export function SecurePartnerPage() {
  const [access, setAccess] = useState<SecureAccess | null>(null);
  const [notice, setNotice] = useState("Validando o acesso seguro da OS…");

  useEffect(() => {
    let handoff: { token?: string; code?: string } | null = null;
    try {
      handoff = JSON.parse(sessionStorage.getItem("oneit.partner.access.v1") ?? "null") as { token?: string; code?: string } | null;
    } catch {
      // O estado comunica uma falha de leitura do handoff externo ao usuário.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotice("O navegador não permitiu recuperar o acesso temporário. Solicite um novo link ao gestor.");
      return;
    }
    if (!handoff?.token || !handoff.code) {
      setNotice("Abra o link completo enviado pelo gestor. Nenhum código adicional é necessário.");
      return;
    }
    void fetch("/api/field-service/partner/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(handoff),
    }).then(async (response) => {
      const payload = await response.json().catch(() => ({})) as { context?: { ticket_number?: string; order_number?: string; service_order_id?: string; title?: string; scheduled_at?: string | null; access_expires_at?: string; location_address?: string; local_contact_name?: string | null; local_contact_phone?: string | null; materials?: Array<{ name: string; quantity: number | string; unit: string }> | null; requester_attachments?: SecureAccess["attachments"]; status?: string; partner_accepted?: boolean; travel_started_at?: string | null; checked_in_at?: string | null; checked_out_at?: string | null; draft?: SecureAccess["draft"] }; code?: string };
      if (!response.ok || !payload.context?.access_expires_at) {
        setNotice(payload.code === "ACCESS_CLOSED" ? "CHAMADO JÁ FINALIZADO\n\nEste atendimento já foi realizado e encerrado. Não é necessário iniciar um novo atendimento. Consulte o gestor caso precise do histórico ou de um novo serviço." : payload.code === "ACCESS_EXPIRED" ? "Este link expirou. Solicite um novo acesso ao gestor." : "Não foi possível validar este acesso. Solicite um novo link.");
        return;
      }
      const context = payload.context;
      const expiresAt = context.access_expires_at as string;
      setAccess({ ticket: context.ticket_number ?? context.order_number ?? "OS", code: handoff.code as string, token: handoff.token as string, orderId: context.service_order_id, title: context.title, scheduledAt: context.scheduled_at, address: context.location_address, contactName: context.local_contact_name, contactPhone: context.local_contact_phone, materials: context.materials, attachments: context.requester_attachments, technician: "Técnico autorizado", expiresAt, status: context.status, accepted: context.partner_accepted, travel_started_at: context.travel_started_at, checked_in_at: context.checked_in_at, checked_out_at: context.checked_out_at, draft: context.draft });
      setNotice("");
    }).catch(() => setNotice("Não foi possível conectar ao servidor. Verifique a conexão e tente novamente."));
  }, []);

  if (access) return <PartnerExecutionFlow access={access} apiAccess={{ token: access.token, code: access.code }} onLocalComplete={() => undefined} />;
  return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5"><section className="w-full max-w-md rounded-2xl border bg-white p-7 shadow-xl shadow-slate-900/10"><p className="text-xs font-semibold tracking-[.16em] text-cyan-700">ONEIT · ACESSO DE CAMPO</p><h1 className="mt-2 text-2xl font-semibold">{notice.startsWith("CHAMADO JÁ FINALIZADO") ? "Chamado já finalizado" : "Confirmando atendimento"}</h1><p role="status" aria-live="polite" className="mt-4 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{notice}</p></section></main>;
}
