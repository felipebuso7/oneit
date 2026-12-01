"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { reviewOrderId } from "@/lib/field-service/review-navigation";

// Navigation context only; authorization remains in the authenticated RPCs.
function returnToReview(formData: FormData, href: string): never {
  const value = formData.get("returnOrderId");
  const orderId = reviewOrderId(typeof value === "string" ? value : undefined);
  const query = new URLSearchParams(href.split("?")[1] ?? "");
  if (orderId) query.set("order", orderId);
  redirect(`/portal/review?${query.toString()}`);
}
import { requireUser } from "@/lib/auth/current-user";
import { reviewSchema } from "@/lib/validation/completion";
import { storeFieldServiceRtoPdf } from "@/lib/reports/store-field-service-rto";
import { parseDistanceKm } from "@/lib/field-service/travel-validation";

function reviewMessage(message: string | undefined): string {
  if (message?.includes("FIELD_REVIEW_LPU_REQUIRED")) return "Selecione ao menos um item da LPU e salve a precificação antes de aprovar a OS.";
  if (message?.includes("FIELD_REVIEW_SUBMISSION_REQUIRED")) return "A execução do técnico não foi encontrada. Não é seguro aprovar esta OS.";
  if (message?.includes("FIELD_REVIEW_INVALID_STATE")) return "Esta OS já foi revisada. Atualize a fila antes de tentar novamente.";
  if (message?.includes("FIELD_REVIEW_ORDER_NOT_COMPLETED")) return "A OS não está mais no estado aguardando validação.";
  if (message?.includes("FIELD_REVIEW_NOT_AUTHORIZED")) return "Seu perfil não pode validar esta OS.";
  if (message?.includes("FIELD_REVIEW_CONCURRENT_UPDATE")) return "A OS foi atualizada por outro usuário. Recarregue a fila.";
  return "Não foi possível registrar a validação da OS.";
}

function closureMessage(message: string | undefined): string {
  if (message?.includes("FIELD_CLOSURE_VERSION_CONFLICT")) return "O chamado foi atualizado por outra pessoa. Recarregue a fila antes de encerrar.";
  if (message?.includes("FIELD_CLOSURE_ALREADY_CLOSED")) return "Este chamado já foi encerrado.";
  if (message?.includes("FIELD_CLOSURE_ORDER_NOT_VALIDATED")) return "A OS ainda não está aprovada para encerramento.";
  if (message?.includes("FIELD_CLOSURE_REVIEW_REQUIRED")) return "Valide a OS antes de encerrar o chamado.";
  if (message?.includes("FIELD_CLOSURE_PDF_REQUIRED")) return "Gere e salve o PDF do RTO antes de encerrar o chamado.";
  if (message?.includes("FIELD_CLOSURE_SELF_APPROVAL_FORBIDDEN")) return "O técnico responsável não pode aprovar o próprio atendimento.";
  return "Encerramento não aceito. Confira o PDF, a versão do chamado e a permissão.";
}

function materialReviewMessage(message: string | undefined): string {
  if (message?.includes("MATERIAL_REVIEW_NOT_AUTHORIZED")) return "Seu perfil não pode revisar materiais.";
  if (message?.includes("MATERIAL_REVIEW_INVALID_STATE")) return "A OS não está mais disponível para revisão de materiais.";
  if (message?.includes("MATERIAL_REVIEW_INVALID_QUANTITY")) return "Informe uma quantidade válida.";
  if (message?.includes("MATERIAL_REVIEW_REASON_REQUIRED")) return "Informe o motivo da decisão (mínimo 3 caracteres).";
  if (message?.includes("MATERIAL_USAGE_NOT_FOUND")) return "O material não foi encontrado. Atualize a fila.";
  return "Não foi possível revisar o material.";
}

export async function reviewTicket(formData: FormData) {
  const parsed = reviewSchema.safeParse({ ticketId: formData.get("ticketId"), version: formData.get("version"), decision: formData.get("decision"), reason: formData.get("reason") });
  if (!parsed.success) redirect("/portal/review?message=Informe+a+decisão+e+uma+justificativa+de+ao+menos+10+caracteres.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("review_ticket", { target_ticket_id: parsed.data.ticketId, expected_version: parsed.data.version, target_decision: parsed.data.decision, target_reason: parsed.data.reason });
  if (error) redirect("/portal/review?message=Revisão+não+aceita.+Verifique+permissão,+versão+e+segregação+de+funções.");
  revalidatePath("/portal/review"); revalidatePath("/portal/field"); revalidatePath("/portal/tickets");
  redirect("/portal/review?message=Revisão+registrada.");
}

export async function reviewFieldServiceOrder(formData: FormData) {
  const queueId = String(formData.get("queueId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(queueId) || !["APPROVE", "RETURN"].includes(decision) || reason.length < 10 || reason.length > 2000) {
    returnToReview(formData, "/portal/review?message=Informe+uma+decisão+e+uma+justificativa+de+ao+menos+10+caracteres.");
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("review_field_service_order", { target_queue_id: queueId, target_decision: decision, target_reason: reason });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(reviewMessage(error.message))}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/service-orders"); revalidatePath("/portal/field-service"); revalidatePath("/portal/tickets");
  returnToReview(formData, "/portal/review?message=Validação+da+OS+registrada.");
}

export async function saveFieldServiceTravelReview(formData: FormData) {
  const orderId = String(formData.get("serviceOrderId") ?? "");
  const originAddress = String(formData.get("originAddress") ?? "").trim();
  const destinationAddress = String(formData.get("destinationAddress") ?? "").trim();
  const oneWayKm = parseDistanceKm(formData.get("oneWayKm"));
  const routeStatus = String(formData.get("routeStatus") ?? "PENDING");
  const routeSource = String(formData.get("routeSource") ?? "MANUAL_ENTRY");
  const manualReason = String(formData.get("manualReason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(orderId) || oneWayKm === null || !originAddress || !destinationAddress || (routeStatus === "MANUALLY_CONFIRMED" && manualReason.length < 3)) {
    returnToReview(formData, "/portal/review?message=Preencha origem, destino, distância e justificativa manual quando aplicável.");
  }
  const { supabase, user } = await requireUser();
  const { data: order } = await supabase.from("service_orders").select("id,organization_id").eq("id", orderId).maybeSingle();
  if (!order) returnToReview(formData, "/portal/review?message=OS não encontrada ou sem permissão.");
  const { error } = await supabase.from("service_order_travel_reviews").upsert({ service_order_id: orderId, organization_id: order.organization_id, origin_address: originAddress, destination_address: destinationAddress, travel_started_at: formData.get("travelStartedAt") || null, checked_in_at: formData.get("checkedInAt") || null, one_way_km: oneWayKm, return_km: oneWayKm, total_km: oneWayKm * 2, route_status: routeStatus, route_source: routeSource, manual_reason: manualReason || null, manual_confirmed_by: routeStatus === "MANUALLY_CONFIRMED" ? user.id : null, manual_confirmed_at: routeStatus === "MANUALLY_CONFIRMED" ? new Date().toISOString() : null, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: "service_order_id" });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent("Não foi possível salvar o deslocamento: " + error.message.slice(0, 120))}`);
  revalidatePath("/portal/review");
  returnToReview(formData, "/portal/review?message=Deslocamento salvo como rascunho.");
}

export async function addFieldServiceOrderLpuLine(formData: FormData) {
  const serviceOrderId = String(formData.get("serviceOrderId") ?? "");
  const lpuItemId = String(formData.get("lpuItemId") ?? "");
  const quantity = Number(formData.get("quantity"));
  if (!/^[0-9a-f-]{36}$/i.test(serviceOrderId) || !/^[0-9a-f-]{36}$/i.test(lpuItemId) || !Number.isFinite(quantity) || quantity <= 0) {
    returnToReview(formData, "/portal/review?message=Informe+um+item+LPU+e+uma+quantidade+válida.");
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("add_field_service_order_lpu_line", { target_service_order_id: serviceOrderId, target_lpu_item_id: lpuItemId, target_quantity: quantity });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("LPU_MATERIAL_REJECTED") ? "Este material foi reprovado pelo gestor e não pode ser aplicado à LPU." : error.message.includes("LPU") ? "Item LPU inválido ou incompatível com a organização." : "Não foi possível lançar o item LPU.")}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=Item+LPU+lançado+na+OS.");
}

export async function reviewFieldServiceMaterial(formData: FormData) {
  const usageId = String(formData.get("usageId") ?? "");
  const action = String(formData.get("reviewAction") ?? "");
  const quantity = Number(formData.get("quantity"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(usageId) || !["ADJUST", "REJECT"].includes(action) || reason.length < 3 || reason.length > 500 || (action === "ADJUST" && (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000))) {
    returnToReview(formData, "/portal/review?message=Informe uma quantidade e um motivo válidos.");
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("review_service_order_material_usage", {
    target_usage_id: usageId,
    target_action: action,
    target_quantity: action === "ADJUST" ? quantity : null,
    target_reason: reason,
  });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(materialReviewMessage(error.message))}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, action === "REJECT" ? "/portal/review?message=Material reprovado e retirado da composição." : "/portal/review?message=Quantidade do material atualizada.");
}

export async function addFieldServiceOrderLpuComposition(formData: FormData) {
  const serviceOrderId = String(formData.get("serviceOrderId") ?? "");
  const compositionId = String(formData.get("compositionId") ?? "");
  const quantity = Number(formData.get("quantity"));
  if (!/^[0-9a-f-]{36}$/i.test(serviceOrderId) || !/^[0-9a-f-]{36}$/i.test(compositionId)
    || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000
    || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001) {
    returnToReview(formData, "/portal/review?message=Informe+uma+composição+LPU+e+uma+quantidade+válida.");
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("add_field_service_order_lpu_composition", {
    target_service_order_id: serviceOrderId,
    target_composition_id: compositionId,
    target_quantity: quantity,
  });
  if (error) {
    const message = error.message.includes("ALREADY_APPLIED") ? "Esta composição já foi aplicada à OS."
      : error.message.includes("ITEM_ALREADY_PRICED") ? "Um item da composição já foi lançado na OS. Revise a LPU antes de continuar."
        : error.message.includes("INVALID_QUANTITY") ? "A quantidade da composição é inválida ou excede o limite."
          : error.message.includes("LPU") ? "Composição LPU inválida ou incompatível com a organização."
            : "Não foi possível lançar a composição LPU.";
    returnToReview(formData, `/portal/review?message=${encodeURIComponent(message)}`);
  }
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=Composição+LPU+lançada+na+OS.");
}

export async function removeFieldServiceOrderLpuLine(formData: FormData) {
  const lineId = String(formData.get("lineId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(lineId) || reason.length < 3 || reason.length > 500) returnToReview(formData, "/portal/review?message=Informe+um+motivo+para+excluir+o+item.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("remove_field_service_order_lpu_line", { target_line_id: lineId, target_reason: reason });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("AUTHORIZED") ? "Seu perfil não pode alterar a composição." : "Não foi possível excluir o item da composição.")}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=Item+removido+da+composição.+O+registro+original+foi+preservado.");
}

export async function restoreFieldServiceOrderLpuLine(formData: FormData) {
  const lineId = String(formData.get("lineId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) returnToReview(formData, "/portal/review?message=Item+LPU+inválido.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("restore_field_service_order_lpu_line", { target_line_id: lineId });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("AUTHORIZED") ? "Seu perfil não pode alterar a composição." : "Não foi possível restaurar o item.")}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=Item+restaurado+na+composição.");
}

export async function updateFieldServiceOrderLpuLineQuantity(formData: FormData) {
  const lineId = String(formData.get("lineId") ?? "");
  const quantity = Number(formData.get("quantity"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(lineId) || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000 || reason.length < 3 || reason.length > 500) returnToReview(formData, "/portal/review?message=Informe+quantidade+e+motivo+válidos.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("update_field_service_order_lpu_line_quantity", { target_line_id: lineId, target_quantity: quantity, target_reason: reason });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("AUTHORIZED") ? "Seu perfil não pode alterar a composição." : "Não foi possível atualizar a quantidade.")}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=Quantidade+atualizada+na+composição.");
}

export async function updateFieldServiceSubmissionReport(formData: FormData) {
  const submissionId = String(formData.get("submissionId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const report = String(formData.get("report") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(submissionId) || report.length < 10 || report.length > 10000 || reason.length < 3 || reason.length > 500) returnToReview(formData, "/portal/review?message=Informe+um+relato+e+motivo+válidos.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("update_field_service_submission_report", { target_submission_id: submissionId, target_report: report, target_reason: reason });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("AUTHORIZED") ? "Seu perfil não pode editar o relato." : "Não foi possível editar o relato do atendimento.")}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service-reports");
  returnToReview(formData, "/portal/review?message=Relato+do+atendimento+atualizado.");
}

export async function reopenFieldServiceReview(formData: FormData) {
  const queueId = String(formData.get("queueId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(queueId) || reason.length < 3 || reason.length > 500) returnToReview(formData, "/portal/review?message=Informe+o+motivo+da+reabertura.");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("reopen_field_service_review", { target_queue_id: queueId, target_reason: reason });
  if (error) {
    const raw = error.message ?? "";
    const code = raw.match(/FIELD_[A-Z0-9_]+|PGRST\d{3}|\b[0-9A-Z]{5}\b|[A-Z][A-Z0-9_]{5,}/)?.[0];
    const message = raw.includes("AUTHORIZED")
      ? "Seu perfil não pode reabrir esta OS."
      : raw.includes("FIELD_REOPEN_CLOSED_FORBIDDEN")
        ? "O chamado já foi encerrado e não pode voltar para edição."
        : raw.includes("FIELD_REOPEN_ORDER_INVALID_STATE")
          ? "A OS não está em um estado válido para reabertura."
          : raw.includes("FIELD_REOPEN_INVALID_STATE")
            ? "A OS não está mais aprovada para reabertura. Atualize a fila."
            : raw.includes("FIELD_REOPEN_REASON_REQUIRED")
              ? "Informe um motivo com pelo menos 3 caracteres."
              : raw.includes("FIELD_REOPEN_NOT_FOUND")
                ? "A OS não foi encontrada na fila de validação. Atualize a fila."
                : `Não foi possível reabrir a OS para correção${code ? ` (${code})` : ""}.`;
    returnToReview(formData, `/portal/review?message=${encodeURIComponent(message)}`);
  }
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=OS+reaberta+para+correção.+Os+dados+do+técnico+foram+preservados.");
}

export async function generateFieldServiceRto(formData: FormData) {
  const queueId = String(formData.get("queueId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(queueId)) returnToReview(formData, "/portal/review?message=Fila+de+RTO+inválida.");
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("generate_field_service_rto", { target_queue_id: queueId });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(error.message.includes("RTO_REVIEW_REQUIRED") ? "A OS precisa estar aprovada para gerar o RTO." : error.message.includes("RTO_DATA_INCOMPLETE") ? "Faltam dados do atendimento técnico (execução, evidências ou assinatura) para gerar o RTO." : error.message.includes("RTO_NOT_AUTHORIZED") ? "Seu perfil não está autorizado a gerar o RTO desta organização." : `Não foi possível gerar o RTO (${error.message.slice(0, 120)}).`)}`);
  try {
    await storeFieldServiceRtoPdf(supabase, data);
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "RTO_STORAGE_UNAVAILABLE";
    // Keep the user-facing message actionable while preserving the internal
    // code for Vercel diagnostics. Do not log snapshot contents or credentials.
    console.error("[RTO] PDF persistence failed", { code, reportId: data });
    if (code === "RTO_DOWNLOAD_UNAVAILABLE") {
      returnToReview(formData, "/portal/review?message=O+RTO+foi+gerado,+mas+o+download+não+ficou+disponível.+Verifique+o+armazenamento+antes+de+encerrar.");
    }
    const message = code === "RTO_SNAPSHOT_UNAVAILABLE"
      ? "O snapshot do RTO não pôde ser lido. Atualize a fila e tente novamente."
      : code === "RTO_REVIEWER_UNAVAILABLE"
        ? "O usuário validador não possui nome cadastrado. Atualize o perfil antes de gerar o RTO."
        : code === "RTO_FILE_ALREADY_REGISTERED"
          ? "Este RTO já possui um PDF registrado. Consulte ou baixe a versão existente antes de tentar gerar outra."
        : code === "RTO_REGISTER_FAILED"
          ? "O PDF foi enviado, mas não foi possível registrar o arquivo no RTO. Tente novamente."
          : "O RTO foi registrado, mas o PDF não foi salvo. Tente novamente.";
    returnToReview(formData, `/portal/review?message=${encodeURIComponent(message)}`);
  }
  revalidatePath("/portal/review"); revalidatePath("/portal/field-service-reports"); revalidatePath("/portal/field-service");
  returnToReview(formData, `/portal/review?message=RTO+e+PDF+gerados%3A+${data}`);
}

export async function closeFieldServiceTicket(formData: FormData) {
  const ticketId = String(formData.get("ticketId") ?? "");
  const reportId = String(formData.get("reportId") ?? "");
  const version = Number(formData.get("version"));
  const reason = String(formData.get("reason") ?? "").trim();
  const exceptionReason = String(formData.get("exceptionReason") ?? "").trim();
  const exceptionAcknowledged = formData.get("exceptionAcknowledged") === "on";
  if (!/^[0-9a-f-]{36}$/i.test(ticketId) || !/^[0-9a-f-]{36}$/i.test(reportId)
    || !Number.isInteger(version) || version < 1 || reason.length < 10 || reason.length > 2000
    || exceptionReason.length < 10 || exceptionReason.length > 2000 || !exceptionAcknowledged) {
    returnToReview(formData, "/portal/review?message=Informe+o+parecer+e+reconheça+a+pendência+de+sincronização+externa.");
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("close_field_service_ticket", {
    target_ticket_id: ticketId,
    expected_version: version,
    target_report_id: reportId,
    target_closure_reason: reason,
    target_exception_reason: exceptionReason,
    exception_acknowledged: exceptionAcknowledged,
  });
  if (error) returnToReview(formData, `/portal/review?message=${encodeURIComponent(closureMessage(error.message))}`);
  revalidatePath("/portal/review"); revalidatePath("/portal/tickets"); revalidatePath("/portal/field"); revalidatePath("/portal/field-service");
  returnToReview(formData, "/portal/review?message=RTO+validado+e+chamado+encerrado.");
}
