"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { loadTicketStatusOptions } from "@/lib/tickets/manual-transition-query";
import { requireUser } from "@/lib/auth/current-user";
import { ticketCommunicationSchema, ticketIdSchema, ticketTriageContextSchema } from "@/lib/validation/ticket";
import { ticketNumberRelationshipSchema } from "@/lib/validation/entity-relationship";

const ticketAssetSchema = z.object({
  ticketId: z.uuid(),
  assetId: z.uuid(),
  relationshipType: z.enum(["AFFECTED", "RELATED", "REPLACEMENT"]),
  notes: z.string().trim().max(2000).optional(),
});

export async function linkAssetToTicket(formData: FormData) {
  const parsed = ticketAssetSchema.safeParse({
    ticketId: formData.get("ticketId"),
    assetId: formData.get("assetId"),
    relationshipType: formData.get("relationshipType"),
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) redirect("/portal/tickets?message=Vínculo+de+ativo+inválido.");

  const { supabase, user } = await requireUser();
  const { data: ticket } = await supabase.from("tickets").select("organization_id").eq("id", parsed.data.ticketId).maybeSingle();
  if (!ticket) redirect("/portal/tickets?message=Chamado+não+encontrado.");

  const { error } = await supabase.from("ticket_assets").insert({
    ticket_id: parsed.data.ticketId,
    asset_id: parsed.data.assetId,
    organization_id: ticket.organization_id,
    relationship_type: parsed.data.relationshipType,
    notes: parsed.data.notes,
    created_by: user.id,
  });
  if (error) redirect(`/portal/tickets/${parsed.data.ticketId}?message=Não+foi+possível+vincular+o+ativo.`);

  revalidatePath(`/portal/tickets/${parsed.data.ticketId}`);
  redirect(`/portal/tickets/${parsed.data.ticketId}?message=Ativo+vinculado+ao+chamado.`);
}

export async function postTicketCommunication(formData: FormData) {
  const parsed = ticketCommunicationSchema.safeParse({ ticketId: formData.get("ticketId"), audience: formData.get("audience"), message: formData.get("message") });
  if (!parsed.success) redirect("/portal/tickets?message=Comunicação+inválida.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("post_ticket_communication", { target_ticket_id: parsed.data.ticketId, target_audience: parsed.data.audience, target_message: parsed.data.message });
  if (error) redirect(`/portal/tickets/${parsed.data.ticketId}?message=Não+foi+possível+registrar+a+comunicação.+Para+o+cliente,+vincule+um+solicitante+com+e-mail+verificado.`);
  revalidatePath(`/portal/tickets/${parsed.data.ticketId}`);
  redirect(`/portal/tickets/${parsed.data.ticketId}?message=${parsed.data.audience === "CUSTOMER" ? "Comunicação+registrada+e+enfileirada+para+e-mail." : "Comunicação+interna+registrada."}`);
}

export async function updateTicketTriageContext(formData: FormData) {
  const parsed = ticketTriageContextSchema.safeParse({ ticketId: formData.get("ticketId"), requesterCollaboratorId: formData.get("requesterCollaboratorId") || undefined, departmentUnitId: formData.get("departmentUnitId") || undefined, serviceOfferingId: formData.get("serviceOfferingId") || undefined });
  if (!parsed.success) redirect("/portal/tickets?message=Dados+de+triagem+inválidos.");
  const { supabase } = await requireUser();
  const value = parsed.data;
  const { error } = await supabase.rpc("update_ticket_triage_context", { target_ticket_id: value.ticketId, target_requester_collaborator_id: value.requesterCollaboratorId ?? null, target_department_unit_id: value.departmentUnitId ?? null, target_service_offering_id: value.serviceOfferingId ?? null });
  if (error) redirect(`/portal/tickets/${value.ticketId}?message=Não+foi+possível+aplicar+o+contexto+de+triagem.`);
  revalidatePath(`/portal/tickets/${value.ticketId}`);
  revalidatePath("/portal/tickets");
  redirect(`/portal/tickets/${value.ticketId}?message=Solicitante,+departamento+e+serviço+atualizados.`);
}

export async function updateTicketBasics(formData: FormData) {
  const ticketId = String(formData.get("ticketId") ?? "");
  const version = Number(formData.get("version"));
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const servicenowNumber = String(formData.get("servicenowNumber") ?? "").trim();
  const impact = String(formData.get("impact") ?? "");
  const urgency = String(formData.get("urgency") ?? "");
  if (!ticketId || !Number.isInteger(version) || version < 1 || title.length < 5 || description.length < 10 || !servicenowNumber || !["LOW", "MEDIUM", "HIGH"].includes(impact) || !["LOW", "MEDIUM", "HIGH"].includes(urgency)) {
    redirect(`/portal/tickets/${ticketId}/edit?message=Confira+os+campos+obrigatórios.`);
  }
  const { supabase } = await requireUser();
  const { data: current } = await supabase.from("tickets").select("operational_status").eq("id", ticketId).maybeSingle();
  if (!current || !["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED"].includes(current.operational_status)) {
    redirect(`/portal/tickets/${ticketId}?message=Este chamado não pode mais ser editado após o início do atendimento.`);
  }
  const { error } = await supabase.from("tickets").update({ title, description, servicenow_number: servicenowNumber, impact, urgency }).eq("id", ticketId).eq("version", version);
  if (error) redirect(`/portal/tickets/${ticketId}/edit?message=${encodeURIComponent(error.message.includes("duplicate") ? "Já existe um chamado com este ServiceNow." : "Não foi possível salvar a edição." )}`);
  revalidatePath(`/portal/tickets/${ticketId}`);
  revalidatePath("/portal/tickets");
  redirect(`/portal/tickets/${ticketId}?message=Chamado+atualizado+com+sucesso.`);
}

export async function linkTicketByNumber(formData: FormData) {
  const parsed = ticketNumberRelationshipSchema.safeParse({ ticketId: formData.get("ticketId"), parentTicketNumber: formData.get("parentTicketNumber"), relationshipType: formData.get("relationshipType"), reason: formData.get("reason") || undefined });
  if (!parsed.success) redirect("/portal/tickets?message=Dados+de+vínculo+inválidos.");
  const { supabase } = await requireUser();
  const value = parsed.data;
  const { data: source } = await supabase.from("tickets").select("organization_id").eq("id", value.ticketId).maybeSingle();
  if (!source) redirect("/portal/tickets?message=Chamado+não+encontrado.");
  const { data: parent } = await supabase.from("tickets").select("id").eq("organization_id", source.organization_id).eq("ticket_number", value.parentTicketNumber).maybeSingle();
  if (!parent) redirect(`/portal/tickets/${value.ticketId}?message=Número+do+chamado+pai+não+encontrado+na+mesma+organização.`);
  const { error } = await supabase.rpc("create_ticket_relationship", { target_organization_id: source.organization_id, target_source_ticket_id: value.ticketId, target_target_ticket_id: parent.id, target_relationship_type: value.relationshipType, target_reason: value.reason ?? null });
  if (error) redirect(`/portal/tickets/${value.ticketId}?message=Não+foi+possível+vincular.+O+chamado+pode+já+ter+um+pai+ou+grupo+definido.`);
  revalidatePath(`/portal/tickets/${value.ticketId}`);
  redirect(`/portal/tickets/${value.ticketId}?message=${value.relationshipType === "MASS_INCIDENT_PARENT" ? "Chamado+vinculado+ao+pai+do+incidente+em+massa." : "Conversa+agrupada+ao+chamado+principal."}`);
}

export async function recordFirstTicketResponse(formData: FormData) {
  const parsed = ticketIdSchema.safeParse({ ticketId: formData.get("ticketId") });
  if (!parsed.success) redirect("/portal/tickets?message=Chamado+inválido.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("record_ticket_first_response", { target_ticket_id: parsed.data.ticketId });
  if (error) redirect(`/portal/tickets/${parsed.data.ticketId}?message=Não+foi+possível+registrar+o+primeiro+atendimento.`);
  revalidatePath(`/portal/tickets/${parsed.data.ticketId}`);
  redirect(`/portal/tickets/${parsed.data.ticketId}?message=Primeiro+atendimento+registrado+no+SLA+e+histórico.`);
}

const statusChangeSchema = z.object({
  ticketId: z.uuid(),
  version: z.coerce.number().int().positive(),
  transition: z.enum(["triage", "queue", "customer", "material", "access", "resume", "cancel"]),
  reason: z.string().trim().max(2000),
});

export async function changeTicketStatus(_previous: { error: string }, formData: FormData) {
  const parsed = statusChangeSchema.safeParse({
    ...Object.fromEntries(formData),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) return { error: "Confira a situação e o motivo informados." };
  const { supabase, user } = await requireUser();
  const { ticketId, version, transition, reason } = parsed.data;
  const { data: ticket } = await supabase.from("tickets")
    .select("id,organization_id,version,operational_status,administrative_status").eq("id", ticketId).maybeSingle();
  if (!ticket) return { error: "Chamado indisponível ou acesso não autorizado." };
  const options = await loadTicketStatusOptions(supabase, user.id, ticket);
  const option = options.find((item) => item.action === transition);
  if (!option) return { error: "A transição não está disponível para este chamado." };
  if (ticket.version !== version) return { error: "O chamado foi atualizado. Recarregue a página antes de tentar novamente." };
  if (option.reason && reason.length < 10) return { error: "Informe um motivo com pelo menos 10 caracteres." };
  if (transition === "cancel" && formData.get("confirmCancellation") !== "on") {
    return { error: "Confirme o cancelamento do chamado e das OS vinculadas." };
  }
  const args = { target_ticket_id: ticketId, expected_version: version };
  const pendingTargets = { customer: "PENDING_CUSTOMER", material: "PENDING_MATERIAL", access: "PENDING_ACCESS" } as const;
  const { error } = transition === "cancel"
    ? await supabase.rpc("cancel_ticket", { ...args, target_reason: reason })
    : transition === "resume"
      ? await supabase.rpc("resume_ticket", { ...args, target_reason: reason })
      : transition === "triage" || transition === "queue"
        ? await supabase.rpc("triage_ticket", { ...args, target_status: transition === "triage" ? "TRIAGE" : "AWAITING_SCHEDULING" })
        : await supabase.rpc("mark_ticket_pending", { ...args, target_status: pendingTargets[transition], target_reason: reason });
  if (error?.message.includes("VERSION_CONFLICT")) {
    return { error: "O chamado foi atualizado por outra pessoa. Recarregue a página e confira a situação." };
  }
  if (error) return { error: "Não foi possível alterar a situação. Confira a permissão e a situação atual do chamado." };
  revalidatePath("/portal/tickets");
  revalidatePath(`/portal/tickets/${ticketId}`);
  redirect(`/portal/tickets/${ticketId}?message=Situação+alterada+com+sucesso.`);
}
