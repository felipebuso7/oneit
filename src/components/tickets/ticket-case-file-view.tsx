import Link from "next/link";

import { OneitStatusBadge } from "@/components/oneit";
import { formatPhone } from "@/lib/format-phone";

type Ticket = {
  id: string;
  ticket_number: string;
  servicenow_number: string | null;
  ticket_type: string;
  title: string;
  description: string | null;
  category_code: string | null;
  service_type_code: string | null;
  impact: string;
  urgency: string;
  priority: string;
  operational_status: string;
  administrative_status: string;
  opened_at: string;
  scheduled_at: string | null;
  closed_at: string | null;
  support_level: string;
  requester_contact_phone: string | null;
};

type Level = { response_minutes: number; resolution_minutes: number; ola_minutes: number; response_due_at: string | null; resolution_due_at: string | null; ola_due_at: string | null; response_met_at: string | null; ola_met_at: string | null; paused_seconds: number };
type Communication = { id: string; audience: string; message: string; target_email: string | null; delivery_status: string; created_at: string };
type TimelineItem = { at: string; title: string; detail?: string; author?: string };

type Props = {
  ticket: Ticket;
  statusControls: React.ReactNode;
  manualCompletionHref?: string;
  company?: string;
  location?: string;
  technician?: string;
  order: { order_number: string; scheduled_at: string | null; checked_in_at: string | null; completed_at: string | null } | null;
  travelAt?: string;
  workAt?: string;
  files: { id: string; name: string; url?: string }[];
  attachmentError: boolean;
  materials: { id: string; material_name: string; quantity: number; unit: string | null }[] | null;
  evidenceCount: number | null;
  firstResponse: React.ReactNode;
  requesterName: string;
  groupLabel: string;
  level: Level | null;
  communications: Communication[];
  timeline: TimelineItem[];
  canDispatch: boolean;
  awaitingValidation: boolean;
  message?: string;
  statusLabel: string;
  onCommunication: (formData: FormData) => void | Promise<void>;
};

export function TicketCaseFileView({ ticket, statusControls, manualCompletionHref, company, location, technician, order, travelAt, workAt, files, attachmentError, materials, evidenceCount, firstResponse, requesterName, groupLabel, level, communications, timeline, canDispatch, awaitingValidation, message, statusLabel, onCommunication }: Props) {
  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <Link href="/portal/tickets" className="text-sm font-medium text-[#0b4a64]">← Voltar aos chamados</Link>
    <header className="mt-4 border-b border-slate-200 pb-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words text-2xl font-semibold text-slate-950">
          {ticket.servicenow_number ? `Chamado ServiceNow ${ticket.servicenow_number}` : `Chamado ${ticket.ticket_number}`}
        </h1>
        <OneitStatusBadge tone={ticket.operational_status === "CANCELLED" ? "danger" : awaitingValidation ? "warning" : "info"}>{statusLabel}</OneitStatusBadge>
      </div>
      <p className="mt-2 break-words text-slate-700">{ticket.title}</p>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Data label="Empresa" value={company ?? "Não identificada"} />
        <Data label="Solicitante" value={requesterName} />
        <Data label="Polo" value={location ?? "Não informado"} />
        <Data label="Técnico responsável" value={technician ?? "Não disponível"} />
        <Data label="Abertura" value={formatDate(ticket.opened_at)} />
        <Data label="Prioridade" value={`P${ticket.priority}`} />
      </dl>
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Ações do chamado">
        {canDispatch ? <>
          <Link href={`/portal/field-service?ticket=${encodeURIComponent(ticket.id)}`} className="oneit-btn oneit-btn--primary">Atribuir técnico e agendar</Link>
          <Link href={`/portal/tickets/${ticket.id}/edit`} className="oneit-btn oneit-btn--secondary">Editar chamado</Link>
        </> : awaitingValidation ? <Link href="/portal/review" className="oneit-btn oneit-btn--primary">Validar OS</Link> : null}
        {manualCompletionHref ? <Link href={manualCompletionHref} className="oneit-btn oneit-btn--secondary">Registrar conclusão manual</Link> : null}
        <a href="#comunicacoes" className="oneit-btn oneit-btn--secondary">Registrar comunicação</a>
        <a href="#historico" className="oneit-btn oneit-btn--secondary">Ver histórico</a>
      </div>
    </header>
    {statusControls}
    {firstResponse}
    {message ? <p role="status" className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">{message}</p> : null}

    <section className="border-b border-slate-200 py-5">
      <h2 className="font-semibold">Identificação do chamado</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Data label="ServiceNow" value={ticket.servicenow_number ?? "Não informado"} />
        <Data label="Identificador interno (FSM)" value={ticket.ticket_number} />
        <Data label="Situação administrativa" value={administrativeLabels[ticket.administrative_status] ?? "Situação não reconhecida"} />
        {groupLabel ? <Data label="Grupo responsável" value={groupLabel} /> : null}
        {ticket.closed_at ? <Data label="Encerramento" value={formatDate(ticket.closed_at)} /> : null}
      </dl>
    </section>

    <section className="border-b border-slate-200 py-5">
      <h2 className="font-semibold">Solicitação</h2>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{ticket.description || "Sem descrição informada."}</p>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <Data label="Telefone de contato" value={formatPhone(ticket.requester_contact_phone)} />
        <Data label="Serviço" value={[ticket.category_code, ticket.service_type_code].filter(Boolean).join(" / ") || "Não classificado"} />
      </dl>
      <h3 className="mt-4 text-sm font-semibold">Anexos</h3>
      {attachmentError ? <p className="mt-2 text-sm">Não foi possível consultar os anexos.</p> : files.length ? (
        <ul className="mt-2 space-y-2 text-sm">
          {files.map((file) => <li key={file.id} className="break-words">{file.url ? <a className="text-sky-900 underline underline-offset-2" href={file.url}>{file.name}</a> : `${file.name} · Arquivo indisponível`}</li>)}
        </ul>
      ) : <p className="mt-2 text-sm text-slate-600">Nenhum anexo registrado.</p>}
    </section>

    <section className="border-b border-slate-200 py-5">
      <h2 className="font-semibold">Atendimento</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Data label="Ordem de serviço" value={order?.order_number ?? "Não disponível"} />
        <Data label="Agendamento" value={formatDate(order?.scheduled_at ?? ticket.scheduled_at)} />
        <Data label="Início do deslocamento" value={formatDate(travelAt ?? null)} />
        <Data label="Registro de chegada" value={formatDate(order?.checked_in_at ?? null)} />
        <Data label="Início do atendimento" value={formatDate(workAt ?? null)} />
        <Data label="Conclusão da execução" value={formatDate(order?.completed_at ?? null)} />
        <Data label="Evidências registradas" value={evidenceCount ?? "Não foi possível consultar"} />
      </dl>
      <h3 className="mt-4 text-sm font-semibold">Materiais</h3>
      {materials?.length ? <ul className="mt-2 divide-y divide-slate-200 text-sm">
        {materials.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
          <span>{item.material_name}</span><span className="tabular-nums">{item.quantity.toLocaleString("pt-BR")} {item.unit}</span>
        </li>)}
      </ul> : <p className="mt-2 text-sm text-slate-600">{materials ? "Nenhum material registrado." : "Não foi possível consultar os materiais."}</p>}
      <details className="mt-4 text-sm">
        <summary className="w-fit cursor-pointer font-medium text-sky-900">Prazos de atendimento (SLA / OLA)</summary>
        {level ? <div className="mt-4 space-y-2 text-sm text-slate-700"><p>Resposta: {level.response_met_at ? `atingida em ${formatDate(level.response_met_at)}` : `prazo ${formatDate(level.response_due_at)}`}</p><p>Resolução: prazo {formatDate(level.resolution_due_at)}</p><p>OLA: {level.ola_met_at ? `atingida em ${formatDate(level.ola_met_at)}` : `prazo ${formatDate(level.ola_due_at)}`}</p><p className="text-slate-500">Pausas acumuladas: {level.paused_seconds} s</p></div> : <p className="mt-4 text-sm text-slate-600">Não há política de SLA/OLA para este chamado.</p>}
      </details>
    </section>

    <section id="comunicacoes" className="scroll-mt-5 border-b border-slate-200 py-5"><h2 className="font-semibold">Comunicações</h2><p className="mt-1 text-sm text-slate-500">Registre atualizações ao solicitante ou notas internas.</p><form action={onCommunication} className="mt-4 space-y-3"><input type="hidden" name="ticketId" value={ticket.id} /><select name="audience" aria-label="Destinatário da comunicação" defaultValue="CUSTOMER" className="w-full rounded-lg border border-slate-300 p-2.5"><option value="CUSTOMER">Comunicação com solicitante (e-mail)</option><option value="INTERNAL">Comunicação interna</option></select><textarea name="message" aria-label="Mensagem" required minLength={3} maxLength={12000} placeholder="Escreva a atualização" className="min-h-24 w-full rounded-lg border border-slate-300 p-2.5" /><button className="rounded-lg border border-[#0b4a64] px-4 py-2.5 text-sm font-semibold text-[#0b4a64]">Registrar comunicação</button></form><ul className="mt-5 space-y-2">{communications.map((item) => <li key={item.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"><p className="font-semibold">{item.audience === "CUSTOMER" ? "Solicitante" : "Interna"} · {deliveryLabels[item.delivery_status] ?? "Situação desconhecida"}</p><p className="mt-1 whitespace-pre-wrap text-slate-700">{item.message}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.created_at)}{item.target_email ? ` · ${item.target_email}` : ""}</p></li>)}{communications.length === 0 ? <li className="text-sm text-slate-500">Nenhuma comunicação registrada.</li> : null}</ul></section>

    <section id="historico" className="scroll-mt-5 border-b border-slate-200 py-5"><h2 className="font-semibold">Histórico</h2>{timeline.length ? <ol className="mt-5 space-y-4 border-l-2 border-slate-200 pl-5">{timeline.map((item, index) => <li key={`${item.at}-${index}`} className="relative text-sm before:absolute before:-left-[1.85rem] before:top-1 before:h-3 before:w-3 before:rounded-full before:bg-cyan-700"><p className="font-medium text-slate-900">{item.title}</p><p className="text-slate-500">{formatDate(item.at)} · {item.author ?? "Autor não informado"}</p>{item.detail ? <p className="mt-1 whitespace-pre-wrap text-slate-600">{item.detail}</p> : null}</li>)}</ol> : <p className="mt-4 text-sm text-slate-600">Nenhum evento visível para este chamado.</p>}</section>
  </section>;
}

export const administrativeLabels: Record<string, string> = {
  AWAITING_TRIAGE: "Aguardando triagem",
  AWAITING_REVIEW: "Aguardando validação",
  RETURNED_TO_TECHNICIAN: "Devolvido ao técnico",
  APPROVED: "Aprovado",
  REPORT_GENERATED: "Relatório gerado",
  SYNC_PENDING: "Aguardando sincronização",
  SYNCHRONIZED: "Sincronizado",
  CLOSED: "Encerrado",
};

const deliveryLabels: Record<string, string> = {
  NOT_REQUESTED: "Sem envio",
  QUEUED: "Aguardando envio",
  SENT: "Enviada",
  FAILED: "Falha no envio",
};

function Data({ label, value }: { label: string; value: React.ReactNode }) { return <div><dt className="text-slate-500">{label}</dt><dd className="mt-0.5 text-slate-900">{value}</dd></div>; }
function formatDate(value: string | null) { return value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Não informado"; }
