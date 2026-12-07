import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TicketStatusForm } from "@/components/tickets/ticket-status-form";
import { loadTicketStatusOptions } from "@/lib/tickets/manual-transition-query";

import { requireUser } from "@/lib/auth/current-user";
import { changeTicketStatus, linkAssetToTicket, linkTicketByNumber, postTicketCommunication, updateTicketTriageContext } from "./actions";
import { FirstResponsePrompt } from "@/components/tickets/first-response-prompt";
import { OneitPageHeader, OneitStatusBadge } from "@/components/oneit";
import { administrativeLabels, TicketCaseFileView } from "@/components/tickets/ticket-case-file-view";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ message?: string }> };

const operationalLabels: Record<string, string> = {
  NEW: "Novo", TRIAGE: "Triagem", AWAITING_SCHEDULING: "Aguardando agendamento", SCHEDULED: "Agendado", ASSIGNED: "Atribuído", TRAVEL_STARTED: "Deslocamento iniciado", ON_SITE: "No local", WORK_STARTED: "Atendimento iniciado", IN_PROGRESS: "Em atendimento", TECHNICALLY_COMPLETED: "Concluído tecnicamente", PENDING_CUSTOMER: "Pendente cliente", PENDING_ACCESS: "Pendente acesso", PENDING_MATERIAL: "Pendente material", PENDING_THIRD_PARTY: "Pendente terceiro", PENDING_CLIENT_IT: "Pendente TI do cliente", RESCHEDULED: "Reagendado", OUT_OF_SCOPE: "Fora de escopo", CANCELLED: "Cancelado", DUPLICATE: "Duplicado", INVALID: "Inválido", WAITING_AUTHORIZATION: "Aguardando autorização",
};

export default async function TicketCaseFilePage({ params, searchParams }: PageProps) {
  const [{ id }, { message }, { supabase, user }] = await Promise.all([params, searchParams, requireUser()]);
  const { data: ticket, error } = await supabase.from("tickets").select("id,version,ticket_number,servicenow_number,customer_id,location_id,ticket_type,title,description,category_code,service_type_code,impact,urgency,priority,operational_status,administrative_status,opened_at,scheduled_at,closed_at,support_level,requester_contact_phone,resolver_group_id,organization_id,source,requester_collaborator_id,department_unit_id,service_offering_id,assigned_technician_id,first_response_at").eq("id", id).maybeSingle();
  if (error || !ticket) notFound();

  const [{ data: statuses }, { data: levels }, { data: pauses }, { data: escalations }, { data: groups }, { data: assets }, { data: ticketAssets }, { data: collaborators }, { data: departments }, { data: offerings }, { data: communications }, { data: relationships }] = await Promise.all([
    supabase.from("ticket_status_history").select("dimension,previous_status,next_status,reason,created_at,actor_id").eq("ticket_id", ticket.id).order("created_at"),
    supabase.from("ticket_service_levels").select("response_minutes,resolution_minutes,ola_minutes,response_due_at,resolution_due_at,ola_due_at,response_met_at,ola_met_at,paused_seconds").eq("ticket_id", ticket.id).maybeSingle(),
    supabase.from("ticket_service_level_pauses").select("reason,started_at,resumed_at,resolution_reason").eq("ticket_id", ticket.id).order("started_at"),
    supabase.from("ticket_escalations").select("escalation_type,source_level,target_level,reason,technical_summary,created_at").eq("ticket_id", ticket.id).order("created_at"),
    supabase.from("support_groups").select("id,code,name").eq("organization_id", ticket.organization_id),
    supabase.from("assets").select("id,asset_code,identifier,manufacturer,model").eq("organization_id", ticket.organization_id).neq("status", "RETIRED").order("asset_code").limit(500),
    supabase.from("ticket_assets").select("id,asset_id,relationship_type,notes,created_at").eq("ticket_id", ticket.id).order("created_at", { ascending: false }),
    supabase.from("collaborators").select("id,full_name").eq("organization_id", ticket.organization_id).eq("status", "ACTIVE").order("full_name"),
    supabase.from("organization_units").select("id,customer_id,name").eq("organization_id", ticket.organization_id).eq("unit_type", "DEPARTMENT").eq("active", true).order("name"),
    supabase.from("service_offerings").select("id,subcategory_id,code,name").eq("active", true).order("name"),
    supabase.from("ticket_communications").select("id,audience,message,target_email,delivery_status,created_at,created_by").eq("ticket_id", ticket.id).order("created_at"),
    supabase.from("entity_relationships").select("id,source_entity_id,target_entity_id,relationship_type,reason,created_at").eq("organization_id", ticket.organization_id).eq("source_entity_type", "TICKET").eq("target_entity_type", "TICKET").or(`source_entity_id.eq.${ticket.id},target_entity_id.eq.${ticket.id}`).in("relationship_type", ["MASS_INCIDENT_PARENT", "CONVERSATION_GROUPED"]),
  ]);
  // A oferta só pode ser usada na triagem quando pertence à mesma organização
  // do chamado. O RLS protege a consulta, mas este filtro evita opções válidas
  // de outra organização aparecerem no formulário e falharem ao salvar.
  const { data: ticketCategories } = await supabase.from("service_categories").select("id").eq("organization_id", ticket.organization_id).eq("active", true);
  const categoryIds = (ticketCategories ?? []).map((item) => item.id);
  const { data: ticketSubcategories } = categoryIds.length
    ? await supabase.from("service_subcategories").select("id").in("category_id", categoryIds).eq("active", true)
    : { data: [] };
  const subcategoryIds = (ticketSubcategories ?? []).map((item) => item.id);
  const organizationOfferings = (offerings ?? []).filter((item) => subcategoryIds.includes(item.subcategory_id));
  const assetById = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  const group = (groups ?? []).find((item) => item.id === ticket.resolver_group_id);
  const requester = (collaborators ?? []).find((item) => item.id === ticket.requester_collaborator_id);
  const { data: currentTechnician } = await supabase.from("technicians").select("id").eq("user_id", user.id).eq("active", true).maybeSingle();
  const shouldPromptFirstResponse = ticket.first_response_at === null && ticket.assigned_technician_id === currentTechnician?.id;
  const relatedTicketIds = [...new Set((relationships ?? []).flatMap((item) => [item.source_entity_id, item.target_entity_id]).filter((item) => item !== ticket.id))];
  const { data: relatedTickets } = relatedTicketIds.length ? await supabase.from("tickets").select("id,ticket_number,title").in("id", relatedTicketIds) : { data: [] };
  const relatedTicketById = new Map((relatedTickets ?? []).map((item) => [item.id, item]));
  const linkedAssetIds = new Set((ticketAssets ?? []).map((item) => item.asset_id));
  const availableAssets = (assets ?? []).filter((asset) => !linkedAssetIds.has(asset.id));
  const actorIds = [...new Set([
    ...(statuses ?? []).flatMap((status) => status.actor_id ? [status.actor_id] : []),
    ...(communications ?? []).map((communication) => communication.created_by),
  ])];
  const { data: actors } = actorIds.length
    ? await supabase.from("user_profiles").select("id,full_name").in("id", actorIds)
    : { data: [] };
  const authors = new Map((actors ?? []).map((actor) => [actor.id, actor.full_name]));
  const timeline = [
    ...(statuses ?? []).map((status) => {
      const operational = status.dimension === "OPERATIONAL";
      const labels = operational ? operationalLabels : administrativeLabels;
      return {
        at: status.created_at,
        author: status.actor_id ? authors.get(status.actor_id) : undefined,
        title: `${operational ? "Situação operacional" : "Situação administrativa"}: ${labels[status.next_status] ?? status.next_status}`,
        detail: [
          status.previous_status ? `Situação anterior: ${labels[status.previous_status] ?? status.previous_status}` : null,
          status.reason ? `Motivo: ${status.reason}` : null,
        ].filter(Boolean).join(" · "),
      };
    }),
    ...(escalations ?? []).map((event) => ({ at: event.created_at, title: `Escalonamento ${event.escalation_type}: N${event.source_level} → N${event.target_level}`, detail: `${event.reason}${event.technical_summary ? ` · ${event.technical_summary}` : ""}` })),
    ...(pauses ?? []).flatMap((pause) => [{ at: pause.started_at, title: "SLA/OLA pausado", detail: pause.reason }, ...(pause.resumed_at ? [{ at: pause.resumed_at, title: "SLA/OLA retomado", detail: pause.resolution_reason ?? undefined }] : [])]),
    ...(ticket.first_response_at ? [{ at: ticket.first_response_at, title: "Primeiro atendimento iniciado", detail: "Analista responsável confirmou o início do atendimento." }] : []),
    ...(communications ?? []).map((communication) => ({ at: communication.created_at, author: authors.get(communication.created_by), title: communication.audience === "CUSTOMER" ? "Comunicação ao solicitante" : "Comunicação interna", detail: communication.message })),
  ].sort((first, second) => Date.parse(first.at) - Date.parse(second.at));
  const canDispatch = ["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED"].includes(ticket.operational_status);
  // O encerramento administrativo do chamado tem precedência sobre o estado
  // técnico da OS. A OS pode permanecer COMPLETED/TECHNICALLY_COMPLETED por
  // rastreabilidade depois que o gestor já validou e encerrou o chamado.
  const awaitingValidation = ticket.administrative_status !== "CLOSED" && ticket.operational_status === "TECHNICALLY_COMPLETED";
  const administrativeLabel = awaitingValidation ? "Validação pendente" : ticket.administrative_status;

  const currentLabel = awaitingValidation ? "Aguardando validação" : operationalLabels[ticket.operational_status] ?? ticket.operational_status;
  const options = await loadTicketStatusOptions(supabase, user.id, ticket);
  const latestStatus = (statuses ?? []).filter((status) => status.dimension === "OPERATIONAL").at(-1);
  const statusControls = <>
    <div className="border-b border-slate-200 py-4 text-sm">
      <p>Situação atual: <strong>{currentLabel}</strong></p>
      <p>Última alteração: {formatDate(latestStatus?.created_at ?? null)}</p>
      <p>Autor: {latestStatus?.actor_id ? authors.get(latestStatus.actor_id) ?? "Não disponível" : "Não informado"}</p>
      <p className="break-words">Motivo: {latestStatus?.reason ?? "Não registrado"}</p>
    </div>
    {options.length ? <TicketStatusForm key={ticket.version} ticketId={ticket.id} version={ticket.version}
      currentLabel={currentLabel} options={options} action={changeTicketStatus} /> : null}
  </>;

  if (process.env.NEXT_PUBLIC_TICKET_DETAIL_LAYOUT !== "legacy") {
    const [{ data: company }, { data: location }, { data: technician }, { data: order }, { data: attachments, error: attachmentError }, { data: materials, error: materialError }, { count: evidenceCount }] = await Promise.all([
      ticket.customer_id ? supabase.from("customers").select("name").eq("id", ticket.customer_id).eq("organization_id", ticket.organization_id).maybeSingle() : { data: null },
      ticket.location_id ? supabase.from("customer_locations").select("name").eq("id", ticket.location_id).eq("organization_id", ticket.organization_id).maybeSingle() : { data: null },
      ticket.assigned_technician_id ? supabase.from("technicians").select("full_name").eq("id", ticket.assigned_technician_id).maybeSingle() : { data: null },
      supabase.from("service_orders").select("id,order_number,status,scheduled_at,checked_in_at,completed_at").eq("ticket_id", ticket.id).eq("organization_id", ticket.organization_id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("ticket_attachments").select("id,file_name,storage_path").eq("ticket_id", ticket.id).eq("organization_id", ticket.organization_id).order("created_at"),
      supabase.from("ticket_materials").select("id,material_name,quantity,unit").eq("ticket_id", ticket.id),
      supabase.from("ticket_evidences").select("id", { count: "exact", head: true }).eq("ticket_id", ticket.id),
    ]);
    const { data: canRegisterCompletion } = order && ["DISPATCHED", "TRAVELING", "CHECKED_IN", "IN_SERVICE"].includes(order.status)
      && ticket.administrative_status !== "CLOSED" && !awaitingValidation && ticket.operational_status !== "CANCELLED"
      ? await supabase.rpc("has_ticket_management_role", { target_organization_id: ticket.organization_id }) : { data: false };
    const files = await Promise.all((attachments ?? []).map(async (file) => {
      const { data } = await supabase.storage.from("ticket-attachments").createSignedUrl(file.storage_path, 900);
      return { id: file.id, name: file.file_name, url: data?.signedUrl };
    }));
    const { data: fieldEvents } = order ? await supabase.from("service_order_events").select("event_type,occurred_at")
      .eq("service_order_id", order.id).eq("organization_id", ticket.organization_id)
      .in("event_type", ["TRAVELING", "SERVICE_STARTED"]).order("occurred_at") : { data: [] };
    return <TicketCaseFileView
      ticket={ticket}
      statusControls={statusControls}
      manualCompletionHref={canRegisterCompletion ? `/portal/tickets/${ticket.id}/manual-completion` : undefined}
      company={company?.name}
      location={location?.name}
      technician={technician?.full_name}
      order={order}
      travelAt={fieldEvents?.find((event) => event.event_type === "TRAVELING")?.occurred_at}
      workAt={fieldEvents?.find((event) => event.event_type === "SERVICE_STARTED")?.occurred_at}
      files={files}
      attachmentError={Boolean(attachmentError)}
      materials={materialError ? null : materials ?? []}
      evidenceCount={evidenceCount}
      firstResponse={shouldPromptFirstResponse ? <FirstResponsePrompt ticketId={ticket.id} /> : null}
      requesterName={requester?.full_name ?? "Não identificado"}
      groupLabel={group ? `${group.code} — ${group.name}` : ""}
      level={levels}
      communications={communications ?? []}
      timeline={timeline}
      canDispatch={canDispatch}
      awaitingValidation={awaitingValidation}
      message={message}
      statusLabel={awaitingValidation ? "Aguardando validação" : operationalLabels[ticket.operational_status] ?? ticket.operational_status}
      onCommunication={postTicketCommunication}
    />;
  }

  return <section className="mx-auto max-w-7xl p-5 sm:p-8"><style>{`section[class*="gap-5"][class*="lg:grid-cols-2"], section[class*="lg:grid-cols-[1fr_360px]"] { display: none; }`}</style>
    {shouldPromptFirstResponse ? <FirstResponsePrompt ticketId={ticket.id} /> : null}
    <Link href="/portal/tickets" className="text-sm font-medium text-[#0b4a64]">← Voltar aos chamados</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><OneitPageHeader eyebrow={ticket.servicenow_number ? `Identificador interno: ${ticket.ticket_number}` : "Detalhes do chamado"} title={ticket.servicenow_number ? `Chamado ServiceNow ${ticket.servicenow_number}` : `Chamado ${ticket.ticket_number}`} description={`${ticket.title} · ${ticket.ticket_type} · P${ticket.priority} · impacto ${ticket.impact} · urgência ${ticket.urgency} · N${ticket.support_level}${group ? ` · ${group.code} — ${group.name}` : ""}`} />{canDispatch ? <Link href={`/portal/field-service?ticket=${encodeURIComponent(ticket.id)}`} className="shrink-0 rounded-lg bg-[#092f40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b4a64]">Atribuir visita</Link> : awaitingValidation ? <Link href="/portal/review" className="shrink-0 rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800">Validar OS</Link> : null}</div>
    {message ? <p role="status" className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">{message}</p> : null}
    {statusControls}
    <nav aria-label="Abas do chamado" className="mt-5 flex gap-2 overflow-x-auto border-b border-slate-300 pb-3 text-sm"><a href="#detalhes" className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white">Principal</a><a href="#comunicacoes" className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 font-medium">Comunicações</a><a href="#historico" className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 font-medium">Histórico</a></nav><span id="comunicacoes" className="sr-only" />
    <section id="detalhes" className="mt-4 scroll-mt-5 rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-semibold text-slate-900">Descrição da solicitação</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{ticket.description || "Sem descrição informada."}</p></section>
    <div className="mt-6 grid gap-4 lg:grid-cols-2"><section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Classificação e ciclo</h2><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Data label="Referência ServiceNow" value={ticket.servicenow_number ?? "Não informada"} /><Data label="Serviço" value={ticket.category_code && ticket.service_type_code ? `${ticket.category_code} / ${ticket.service_type_code}` : "Não classificado"} /><Data label="Operação" value={<OneitStatusBadge tone={ticket.operational_status === "CANCELLED" ? "danger" : ticket.operational_status === "TECHNICALLY_COMPLETED" ? "warning" : "info"}>{awaitingValidation ? "Aguardando validação" : operationalLabels[ticket.operational_status] ?? ticket.operational_status}</OneitStatusBadge>} /><Data label="Administrativo" value={<OneitStatusBadge tone={awaitingValidation ? "warning" : ticket.administrative_status === "CLOSED" ? "success" : "neutral"}>{administrativeLabel}</OneitStatusBadge>} /><Data label="Recebimento" value={formatDate(ticket.opened_at)} />{ticket.scheduled_at ? <Data label="Agendamento" value={formatDate(ticket.scheduled_at)} /> : null}{ticket.closed_at ? <Data label="Fechamento" value={formatDate(ticket.closed_at)} /> : null}</dl>{awaitingValidation ? <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">O técnico encerrou a execução. A conclusão definitiva depende da validação gerencial e do RTO.</p> : null}</section><section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Memória de cálculo SLA / OLA</h2>{levels ? <div className="mt-3 space-y-2 text-sm"><p>Regra snapshot: resposta {levels.response_minutes} min · resolução {levels.resolution_minutes} min · OLA {levels.ola_minutes} min.</p><p>Resposta: {levels.response_met_at ? `atingida em ${formatDate(levels.response_met_at)}` : `prazo ${formatDate(levels.response_due_at)}`}</p><p>OLA: {levels.ola_met_at ? `atingida em ${formatDate(levels.ola_met_at)}` : `prazo ${formatDate(levels.ola_due_at)}`}</p><p>Pausas acumuladas: {levels.paused_seconds} segundos.</p></div> : <p className="mt-3 text-sm text-slate-600">Não há política de SLA/OLA snapshot para este chamado.</p>}</section></div>
    <section className="mt-6 grid gap-5 lg:grid-cols-2"><form action={linkTicketByNumber} className="space-y-3 rounded-xl border bg-white p-5"><input type="hidden" name="ticketId" value={ticket.id} /><h2 className="font-semibold">Vincular ou agrupar chamado</h2><p className="text-sm text-slate-500">Use “vincular” para incidente em massa. Use “agrupar conversas” quando importações representam a mesma conversa.</p><select name="relationshipType" defaultValue="MASS_INCIDENT_PARENT" className="w-full rounded-lg border border-slate-300 p-2.5"><option value="MASS_INCIDENT_PARENT">Vincular a chamado pai (incidente em massa)</option><option value="CONVERSATION_GROUPED">Agrupar conversa ao chamado principal</option></select><input name="parentTicketNumber" required placeholder="Número do chamado pai, ex.: FSM-2026-000001" className="w-full rounded-lg border border-slate-300 p-2.5" /><textarea name="reason" maxLength={2000} placeholder="Motivo do vínculo (opcional)" className="min-h-20 w-full rounded-lg border border-slate-300 p-2.5" /><button className="rounded-lg border border-[#0b4a64] px-4 py-2.5 text-sm font-semibold text-[#0b4a64]">Confirmar vínculo</button><ul className="space-y-2 text-sm">{(relationships ?? []).map((item) => { const otherId = item.source_entity_id === ticket.id ? item.target_entity_id : item.source_entity_id; const other = relatedTicketById.get(otherId); return <li key={item.id} className="rounded border bg-slate-50 p-3"><span className="font-semibold">{item.relationship_type === "MASS_INCIDENT_PARENT" ? "Incidente em massa" : "Conversa agrupada"}:</span> {other ? <Link href={`/portal/tickets/${other.id}`} className="text-[#0b4a64] underline">{other.ticket_number} — {other.title}</Link> : "Chamado indisponível"}{item.reason ? <p className="mt-1 text-slate-600">{item.reason}</p> : null}</li>; })}{!(relationships ?? []).length ? <li className="text-slate-500">Nenhum vínculo registrado.</li> : null}</ul></form><form action={updateTicketTriageContext} className="space-y-3 rounded-xl border bg-white p-5"><input type="hidden" name="ticketId" value={ticket.id} /><h2 className="font-semibold">Triagem e classificação</h2><p className="text-sm text-slate-500">Origem: {ticket.source} · Solicitante atual: {requester?.full_name ?? "Não identificado"}.</p><select name="requesterCollaboratorId" defaultValue={ticket.requester_collaborator_id ?? ""} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="">Solicitante não identificado</option>{(collaborators ?? []).map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select><select name="departmentUnitId" defaultValue={ticket.department_unit_id ?? ""} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="">Departamento não definido</option>{(departments ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select name="serviceOfferingId" defaultValue={ticket.service_offering_id ?? ""} className="w-full rounded-lg border border-slate-300 p-2.5"><option value="">Serviço não classificado</option>{organizationOfferings.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select><button className="rounded-lg bg-[#092f40] px-4 py-2.5 text-sm font-semibold text-white">Aplicar serviço e contexto</button></form></section><section className="mt-6 rounded-xl border bg-white p-5"><h2 className="font-semibold">Comunicações</h2><p className="mt-1 text-sm text-slate-500">Cliente: registra e enfileira e-mail. Interna: registra somente no dossiê.</p><form action={postTicketCommunication} className="mt-3 space-y-3"><input type="hidden" name="ticketId" value={ticket.id} /><select name="audience" defaultValue="CUSTOMER" className="w-full rounded-lg border border-slate-300 p-2.5"><option value="CUSTOMER">Comunicação com solicitante (e-mail)</option><option value="INTERNAL">Comunicação interna</option></select><textarea name="message" required minLength={3} maxLength={12000} placeholder="Escreva a atualização" className="min-h-24 w-full rounded-lg border border-slate-300 p-2.5" /><button className="rounded-lg border border-[#0b4a64] px-4 py-2.5 text-sm font-semibold text-[#0b4a64]">Registrar comunicação</button></form><ul className="mt-4 space-y-2">{(communications ?? []).map((item) => <li key={item.id} className="rounded border bg-slate-50 p-3 text-sm"><p className="font-semibold">{item.audience === "CUSTOMER" ? "Solicitante" : "Interna"} · {item.delivery_status}</p><p className="mt-1 whitespace-pre-wrap">{item.message}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.created_at)}{item.target_email ? ` · ${item.target_email}` : ""}</p></li>)}{!(communications ?? []).length ? <li className="text-sm text-slate-500">Nenhuma comunicação registrada.</li> : null}</ul></section>
    <section className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]"><div className="rounded-xl border bg-white"><div className="border-b p-5"><h2 className="font-semibold">Ativos relacionados</h2><p className="mt-1 text-sm text-slate-500">Equipamentos afetados, relacionados ou de substituição neste atendimento.</p></div><ul className="divide-y">{(ticketAssets ?? []).map((item) => { const asset = assetById.get(item.asset_id); return <li key={item.id} className="p-4"><div className="flex items-start justify-between gap-3"><div><Link href={`/portal/assets/${item.asset_id}`} className="font-semibold text-[#0b4a64] hover:underline">{asset?.asset_code ?? item.asset_id.slice(0, 8)}</Link><p className="mt-1 text-sm text-slate-600">{asset ? `${asset.manufacturer ?? ""} ${asset.model ?? ""} · ${asset.identifier ?? "Sem identificador"}` : "Ativo não disponível"}</p>{item.notes ? <p className="mt-2 text-sm text-slate-500">{item.notes}</p> : null}</div><span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">{relationshipLabel(item.relationship_type)}</span></div></li>; })}{!(ticketAssets ?? []).length ? <li className="p-5 text-sm text-slate-500">Nenhum ativo relacionado.</li> : null}</ul></div><form action={linkAssetToTicket} className="space-y-3 rounded-xl border bg-white p-5 shadow-sm"><input type="hidden" name="ticketId" value={ticket.id} /><h2 className="font-semibold">Vincular ativo</h2><p className="text-sm text-slate-500">Apenas ativos da mesma organização podem ser selecionados.</p><select name="assetId" required defaultValue="" className="w-full rounded-lg border border-slate-300 p-2.5"><option value="" disabled>Selecione o ativo</option>{availableAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.asset_code} — {asset.manufacturer} {asset.model}</option>)}</select><select name="relationshipType" defaultValue="AFFECTED" className="w-full rounded-lg border border-slate-300 p-2.5"><option value="AFFECTED">Ativo afetado</option><option value="RELATED">Ativo relacionado</option><option value="REPLACEMENT">Ativo de substituição</option></select><textarea name="notes" maxLength={2000} placeholder="Observação do vínculo (opcional)" className="min-h-24 w-full rounded-lg border border-slate-300 p-2.5" /><button disabled={!availableAssets.length} className="rounded-lg bg-[#092f40] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300">Vincular ativo</button></form></section>
    <section id="historico" className="mt-6 rounded-xl border bg-white p-5"><h2 className="font-semibold">Histórico completo</h2><p className="mt-1 text-sm text-slate-500">Registro cronológico de entrada, triagem, atendimento, comunicação, pausas, transferências e fechamento.</p>{timeline.length ? <ol className="mt-4 space-y-4 border-l-2 border-slate-200 pl-5">{timeline.map((item, index) => <li key={`${item.at}-${index}`} className="relative text-sm before:absolute before:-left-[1.85rem] before:top-1 before:h-3 before:w-3 before:rounded-full before:bg-cyan-700"><p className="font-medium">{item.title}</p><p className="text-slate-500">{formatDate(item.at)}</p>{item.detail ? <p className="mt-1 whitespace-pre-wrap text-slate-600">{item.detail}</p> : null}</li>)}</ol> : <p className="mt-3 text-sm text-slate-600">Nenhum evento visível para este chamado.</p>}</section>
  </section>;
}

function Data({ label, value }: { label: string; value: ReactNode }) { return <div><dt className="text-slate-500">{label}</dt><dd>{value}</dd></div>; }
function formatDate(value: string) { return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }); }
function relationshipLabel(value: string) { return ({ AFFECTED: "Afetado", RELATED: "Relacionado", REPLACEMENT: "Substituição" }[value] ?? value); }
