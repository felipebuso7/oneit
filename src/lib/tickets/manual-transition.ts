import { canOfferTicketCancellation } from "./queue-permissions";

export type StatusAction = "triage" | "queue" | "customer" | "material" | "access" | "resume" | "cancel";

const options = {
  triage: { label: "Em triagem", description: "Inicia a análise da solicitação.", reason: false },
  queue: { label: "Aguardando agendamento", description: "Libera o chamado para planejamento da visita.", reason: false },
  customer: { label: "Aguardando cliente", description: "Registra uma pendência que depende do cliente.", reason: true },
  material: { label: "Aguardando material", description: "Registra a falta de material para prosseguir.", reason: true },
  access: { label: "Aguardando acesso", description: "Registra o impedimento de acesso ao local.", reason: true },
  resume: { label: "Retomar situação anterior", description: "Encerra a pendência e volta à situação registrada antes dela.", reason: true },
  cancel: { label: "Cancelado", description: "Cancela o chamado e as ordens de serviço vinculadas.", reason: true },
} satisfies Record<StatusAction, { label: string; description: string; reason: boolean }>;

export function ticketStatusOptions(context: {
  can_manage: boolean;
  is_master: boolean;
  administrative_status: string;
  operational_status: string;
  pendingStatus?: string;
}) {
  if (!context.can_manage || context.operational_status === "CANCELLED") return [];
  const current = context.operational_status;
  const actions: StatusAction[] = [];
  if (context.administrative_status !== "CLOSED") {
    if (current === "NEW") actions.push("triage");
    if (current === "TRIAGE") actions.push("queue");
    if (["TRIAGE", "IN_PROGRESS"].includes(current)) actions.push("customer");
    if (["AWAITING_SCHEDULING", "WORK_STARTED", "IN_PROGRESS"].includes(current)) actions.push("material");
    if (["TRAVEL_STARTED", "ON_SITE"].includes(current)) actions.push("access");
    if (context.pendingStatus === current) actions.push("resume");
  }
  if (canOfferTicketCancellation(context)) actions.push("cancel");
  return actions.map((action) => ({ action, ...options[action] }));
}
