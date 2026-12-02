import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/http/limited-body";
import { hasSameOrigin } from "@/lib/http/same-origin";
import { buildWhatsAppMessage } from "@/lib/field-service/whatsapp-message";
import { whatsappRecipient } from "@/lib/field-service/dispatch-sharing";

const schema = z.object({
  ticketId: z.string().uuid(),
  technicianId: z.string().uuid(),
  locationId: z.string().uuid(),
  plannedStartAt: z.string().datetime({ offset: true }),
  plannedEndAt: z.string().datetime({ offset: true }),
  localContactName: z.string().trim().max(160).optional(),
  localContactPhone: z.string().trim().max(40).optional(),
  partnerWhatsapp: z.string().trim().max(40).nullable().optional(),
  partnerOrderNumber: z.string().max(120).nullable().optional(),
  // `whatsapp` was used by an older client. Normalize it at the API boundary
  // so a cached tab cannot be rejected before persistence.
  deliveryMode: z.preprocess((value) => value === "whatsapp" ? "automatic" : value, z.enum(["automatic", "manual"])).default("automatic"),
  idempotencyKey: z.string().trim().min(16).max(120).optional(),
});

const reply = (status: number, code: string, requestId: string, extra: Record<string, unknown> = {}) => Response.json({ success: false, code, requestId, ...extra }, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });

const isLegacySchemaError = (error: { code?: string | null; message?: string | null } | null | undefined) => {
  const value = `${error?.code ?? ""} ${error?.message ?? ""}`;
  return /column .* does not exist|relation .* does not exist|schema cache|PGRST202|PGRST204/i.test(value);
};

type ManualMessageResult = { accessUrl?: string; messageText?: string; error?: string; diagnosticCode?: string };

async function prepareManualMessage(supabase: Awaited<ReturnType<typeof createClient>>, request: Request, requestId: string, serviceOrderId: string, ticketReference: { ticket_number: string; title: string; requester_contact_name?: string | null; requester_contact_phone?: string | null }, technician: { full_name: string; phone?: string | null }, locationId: string, plannedStartAt: string, partnerWhatsapp: string | null, partnerOrderNumber: string | null, orderNumber: string): Promise<ManualMessageResult> {
  const { data: accessData, error: accessError } = await supabase.rpc("create_service_order_partner_access", { target_service_order_id: serviceOrderId, target_supplier_id: null, target_valid_for_minutes: 480 });
  const access = Array.isArray(accessData) ? accessData[0] : null;
  if (accessError || !access?.access_token || !access.access_code) {
    console.error("[field-service/dispatch] partner access generation failed", { requestId, code: accessError?.code, details: accessError?.details, hint: accessError?.hint, message: accessError?.message ?? "empty access result", serviceOrderId });
    return { error: "PARTNER_ACCESS_DATABASE_ERROR" as const, diagnosticCode: accessError?.code ?? "EMPTY_RESULT" };
  }
  // The canonical dispatch location table is customer_locations. The old
  // `locations` relation is not installed in production and made every
  // manual fallback fail after the dispatch itself had already completed.
  const { data: location, error: locationError } = await supabase.from("customer_locations").select("name,street,street_number,complement,district,postal_code,city,state_code").eq("id", locationId).maybeSingle();
  if (locationError) {
    console.error("[field-service/dispatch] location lookup failed", { requestId, code: locationError.code, details: locationError.details, hint: locationError.hint, message: locationError.message, locationId });
    return { error: "DISPATCH_DATABASE_ERROR" as const, diagnosticCode: locationError.code ?? "LOCATION_LOOKUP_FAILED" };
  }
  const phone = whatsappRecipient(partnerWhatsapp || technician.phone || "");
  if (!phone) return { error: "DISPATCH_PHONE_REQUIRED" as const };
  const accessUrl = `${new URL(request.url).origin}/field-service/partner/access#token=${encodeURIComponent(access.access_token)}&code=${encodeURIComponent(access.access_code)}`;
  const address = location ? `${location.name} · ${[location.street, location.street_number, location.complement, location.district, location.postal_code, location.city, location.state_code].filter(Boolean).join(", ")}` : null;
  const messageText = buildWhatsAppMessage({ technicianName: technician.full_name, ticketNumber: ticketReference.ticket_number, orderNumber, partnerOrderNumber, requesterName: ticketReference.requester_contact_name, requesterPhone: ticketReference.requester_contact_phone, address, scheduledAt: plannedStartAt, description: ticketReference.title, accessUrl });
  return { accessUrl, messageText };
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    return await dispatchPost(request, requestId);
  } catch (error) {
    console.error("[field-service/dispatch] unhandled request failure", {
      requestId,
      code: error instanceof Error ? error.name : "UNKNOWN_ERROR",
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return reply(500, "DISPATCH_INTERNAL_ERROR", requestId, { phase: "unhandled", persisted: false });
  }
}

async function dispatchPost(request: Request, requestId: string) {
  if (!hasSameOrigin(request)) return reply(403, "ORIGIN_REJECTED", requestId);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED", requestId);
  const raw = await readLimitedBody(request, 8 * 1024);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE", requestId);
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON", requestId); }
  const parsed = schema.safeParse(input);
  if (!parsed.success || new Date(parsed.data.plannedEndAt) <= new Date(parsed.data.plannedStartAt)) return reply(400, "INVALID_DISPATCH", requestId);

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return reply(401, "AUTH_REQUIRED", requestId, { phase: "authentication", persisted: false });
  const value = parsed.data;
  // requester_contact_name is optional legacy data and is absent from some
  // production schemas. Keep the dispatch contract on columns that exist in
  // the deployed schema; the message builder already treats the name as
  // optional while requester_contact_phone remains available.
  const { data: ticketReference, error: ticketReferenceError } = await supabase
    .from("tickets")
    .select("organization_id,ticket_number,title,requester_contact_phone")
    .eq("id", value.ticketId)
    .maybeSingle();
  if (ticketReferenceError || !ticketReference) {
    console.error("[field-service/dispatch] ticket lookup failed", { requestId, code: ticketReferenceError?.code, details: ticketReferenceError?.details, hint: ticketReferenceError?.hint, message: ticketReferenceError?.message ?? "ticket not found", ticketId: value.ticketId });
    return reply(409, "DISPATCH_STATE_CONFLICT", requestId, { phase: "ticket_lookup", persisted: false });
  }

  const { data: operationalTechnician, error: operationalTechnicianError } = await supabase
    .from("technicians")
    .select("id, organization_id, full_name, email, phone, employment_type, active, status")
    .eq("id", value.technicianId)
    .eq("organization_id", ticketReference.organization_id)
    .maybeSingle();
  if (operationalTechnicianError || !operationalTechnician || !operationalTechnician.active || ["OFFLINE", "UNAVAILABLE", "VACATION"].includes(operationalTechnician.status)) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, { phase: "technician_validation", persisted: false });

  const { data: technicianMapping, error: technicianMappingError } = await supabase
    .from("field_service_technicians")
    .select("id, active, technician_type")
    .eq("organization_id", ticketReference.organization_id)
    .eq("operational_technician_id", value.technicianId)
    .maybeSingle();
  if (technicianMappingError) {
    const message = technicianMappingError.message ?? "";
    console.error("[field-service/dispatch] technician mapping lookup failed", { requestId, code: technicianMappingError.code, message });
    // Older production databases may not have the additive mapping table yet.
    // In that case the atomic dispatch RPC remains the source of truth.
    if (!isLegacySchemaError(technicianMappingError)) {
      return reply(503, "DISPATCH_MAPPING_UNAVAILABLE", requestId, { phase: "technician_mapping", persisted: false });
    }
  }
  if (technicianMapping && !technicianMapping.active) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, { phase: "technician_mapping", persisted: false });
  const isPartnerTechnician = technicianMapping?.technician_type === "partner";
  if (value.deliveryMode === "manual" && !whatsappRecipient(value.partnerWhatsapp ?? operationalTechnician.phone ?? "")) return reply(422, "DISPATCH_PHONE_REQUIRED", requestId, { phase: "message_validation", persisted: false });
  if (value.idempotencyKey) {
    const { data: existingByKey, error: existingByKeyError } = await supabase
      .from("service_orders")
      .select("id,order_number,technician_id,scheduled_at,dispatch_delivery_mode,dispatch_message_status")
      .eq("organization_id", ticketReference.organization_id)
      .eq("dispatch_request_id", value.idempotencyKey)
      .maybeSingle();
    if (existingByKeyError && !isLegacySchemaError(existingByKeyError)) return reply(503, "DISPATCH_DATABASE_ERROR", requestId, { phase: "idempotency_lookup", persisted: false, diagnosticCode: existingByKeyError.code });
    if (existingByKeyError) console.warn("[field-service/dispatch] idempotency column unavailable; relying on atomic ticket guard", { requestId, code: existingByKeyError.code, message: existingByKeyError.message });
    if (existingByKey) {
      const manual = value.deliveryMode === "manual"
        ? await prepareManualMessage(supabase, request, requestId, existingByKey.id, ticketReference, operationalTechnician, value.locationId, value.plannedStartAt, value.partnerWhatsapp ?? null, value.partnerOrderNumber ?? null, existingByKey.order_number)
        : {};
      if (manual.error) return reply(manual.error === "DISPATCH_PHONE_REQUIRED" ? 422 : 503, manual.error, requestId, { phase: "message_generation", persisted: true, dispatchId: existingByKey.id, diagnosticCode: manual.diagnosticCode });
      return Response.json({ success: true, persisted: true, metadataPersisted: true, dispatch: { service_order_id: existingByKey.id, order_number: existingByKey.order_number }, dispatchId: existingByKey.id, scheduleId: null, deliveryMode: value.deliveryMode, messageStatus: value.deliveryMode === "manual" ? "pending_manual_send" : "automatic_send_failed", messageCopiedByServer: false, ...manual, requestId }, { status: 200, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
    }
  }
  // A missing mapping is a legacy-data condition, not a reason to block a
  // dispatcher. The authenticated dispatcher is allowed to execute the
  // atomic dispatch RPC, while creation/repair of the administrative mapping
  // remains restricted to its owner/admin workflow. An explicit inactive
  // mapping is still respected above.

  // Internal technicians use the stable seven-argument operational RPC. The
  // partner extension is additive and is only required when the official
  // mapping says that this assignment is a partner assignment. This keeps a
  // normal dispatch independent from an optional partner migration in a
  // partially rolled-out production schema.
  let { data, error } = isPartnerTechnician
    ? await supabase.rpc("dispatch_ticket_to_field", {
        target_ticket_id: value.ticketId,
        target_technician_id: value.technicianId,
        target_location_id: value.locationId,
        target_planned_start_at: value.plannedStartAt,
        target_planned_end_at: value.plannedEndAt,
        target_local_contact_name: value.localContactName ?? null,
        target_local_contact_phone: value.localContactPhone ?? null,
        target_partner_whatsapp: value.partnerWhatsapp ?? null,
        target_partner_order_number: value.partnerOrderNumber ?? null,
      })
    : await supabase.rpc("dispatch_ticket_to_field", {
        target_ticket_id: value.ticketId,
        target_technician_id: value.technicianId,
        target_location_id: value.locationId,
        target_planned_start_at: value.plannedStartAt,
        target_planned_end_at: value.plannedEndAt,
        target_local_contact_name: value.localContactName ?? null,
        target_local_contact_phone: value.localContactPhone ?? null,
      });
  // Keep dispatch operational while an older production database still has
  // the pre-partner seven-argument RPC installed. The additive migration will
  // switch this path back to the full payload automatically.
  if (isPartnerTechnician && error && /function .*dispatch_ticket_to_field.*does not exist|could not find the function|schema cache|PGRST202/i.test(`${error.code ?? ""} ${error.message ?? ""}`)) {
    const legacy = await supabase.rpc("dispatch_ticket_to_field", {
      target_ticket_id: value.ticketId,
      target_technician_id: value.technicianId,
      target_location_id: value.locationId,
      target_planned_start_at: value.plannedStartAt,
      target_planned_end_at: value.plannedEndAt,
      target_local_contact_name: value.localContactName ?? null,
      target_local_contact_phone: value.localContactPhone ?? null,
    });
    data = legacy.data;
    error = legacy.error;
  }
  let dispatch = Array.isArray(data) ? data[0] : null;
  if (error || !dispatch) {
    const message = error?.message ?? "";
    console.error("[field-service/dispatch] RPC failed", {
      requestId,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      message,
      hasDispatchResult: Boolean(dispatch),
    });
    if (message.includes("SCHEDULE_CONFLICT")) return reply(409, "SCHEDULE_CONFLICT", requestId, { phase: "dispatch_rpc", persisted: false });
    if (message.includes("ORDER_ALREADY_EXISTS")) {
      // A timeout or a lost response may have committed the order. Recover the
      // same assignment instead of forcing a second dispatch or leaving the
      // operator with no way to obtain the message/link.
      const { data: existingOrder, error: existingOrderError } = await supabase
        .from("service_orders")
        .select("id,order_number,technician_id,scheduled_at,location_id,status")
        .eq("organization_id", ticketReference.organization_id)
        .eq("ticket_id", value.ticketId)
        .maybeSingle();
      if (existingOrderError || !existingOrder) return reply(409, "DISPATCH_STATE_CONFLICT", requestId, { phase: "dispatch_rpc", persisted: false, diagnosticCode: existingOrderError?.code ?? "ORDER_NOT_FOUND_AFTER_CONFLICT" });
      const sameAssignment = existingOrder.technician_id === value.technicianId
        && existingOrder.location_id === value.locationId
        && existingOrder.scheduled_at
        && Math.abs(new Date(existingOrder.scheduled_at).getTime() - new Date(value.plannedStartAt).getTime()) < 1000;
      if (!sameAssignment) return reply(409, "DISPATCH_STATE_CONFLICT", requestId, { phase: "dispatch_rpc", persisted: true, dispatchId: existingOrder.id, diagnosticCode: "ORDER_ALREADY_ASSIGNED_DIFFERENTLY" });
      dispatch = { service_order_id: existingOrder.id, order_number: existingOrder.order_number, route_stop_id: null };
      error = null;
    }
    if (error && message.includes("INVALID_TICKET_STATE")) return reply(409, "DISPATCH_STATE_CONFLICT", requestId, { phase: "dispatch_rpc", persisted: false });
    if (message.includes("NOT_AUTHORIZED")) return reply(403, "DISPATCH_NOT_AUTHORIZED", requestId, { phase: "dispatch_rpc", persisted: false });
    if (message.includes("INVALID_TECHNICIAN") || message.includes("INVALID_LOCATION") || message.includes("INVALID_WINDOW")) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, { phase: "dispatch_rpc", persisted: false });
    if (message.includes("PARTNER_WHATSAPP_REQUIRED")) return reply(422, "PARTNER_WHATSAPP_REQUIRED", requestId, { phase: "dispatch_rpc", persisted: false });
    if (error) return reply(503, "DISPATCH_DATABASE_ERROR", requestId, { phase: "dispatch_rpc", persisted: false, diagnosticCode: error?.code ?? "RPC_FAILED" });
  }
  let metadataPersisted = true;
  if (dispatch.service_order_id) {
    const { data: metadataRow, error: metadataError } = await supabase.from("service_orders").update({
      dispatch_delivery_mode: value.deliveryMode,
      dispatch_message_status: value.deliveryMode === "manual" ? "pending_manual_send" : "automatic_send_failed",
      dispatch_request_id: value.idempotencyKey ?? requestId,
      dispatch_message_template_version: "field-service-whatsapp-v1",
    }).eq("id", dispatch.service_order_id).eq("organization_id", ticketReference.organization_id).select("id").maybeSingle();
    if (metadataError || !metadataRow) {
      if (metadataError && isLegacySchemaError(metadataError)) {
        metadataPersisted = false;
        console.warn("[field-service/dispatch] delivery metadata migration is not installed; core dispatch remains recoverable", { requestId, code: metadataError.code, message: metadataError.message, serviceOrderId: dispatch.service_order_id });
      } else {
      console.error("[field-service/dispatch] manual delivery metadata failed", { requestId, code: metadataError?.code, message: metadataError?.message ?? "No row was updated (RLS or stale service order)", serviceOrderId: dispatch.service_order_id });
      return reply(503, "DISPATCH_METADATA_UNAVAILABLE", requestId, { phase: "metadata_persistence", persisted: true, dispatchId: dispatch.service_order_id, scheduleId: dispatch.route_stop_id, diagnosticCode: metadataError?.code ?? "NO_ROW_UPDATED" });
      }
    }
    const manual = value.deliveryMode === "manual"
      ? await prepareManualMessage(supabase, request, requestId, dispatch.service_order_id, ticketReference, operationalTechnician, value.locationId, value.plannedStartAt, value.partnerWhatsapp ?? null, value.partnerOrderNumber ?? null, dispatch.order_number)
      : {};
    if (manual.error) return reply(manual.error === "DISPATCH_PHONE_REQUIRED" ? 422 : 503, manual.error, requestId, { phase: "message_generation", persisted: true, dispatchId: dispatch.service_order_id, scheduleId: dispatch.route_stop_id, metadataPersisted, diagnosticCode: manual.diagnosticCode });
    if (value.deliveryMode === "manual") {
      await supabase.from("audit_logs").insert({ organization_id: ticketReference.organization_id, actor_id: auth.user.id, action: "FIELD_DISPATCH_MANUAL_DELIVERY", entity_type: "service_order", entity_id: dispatch.service_order_id, after_value: { delivery_mode: "manual", message_status: "pending_manual_send", request_id: requestId, template_version: "field-service-whatsapp-v1" }, source: "WEB" });
      return Response.json({ success: true, persisted: true, metadataPersisted, dispatch, dispatchId: dispatch.service_order_id, scheduleId: dispatch.route_stop_id, deliveryMode: "manual", messageStatus: "pending_manual_send", messageCopiedByServer: false, ...manual, requestId }, { status: 201, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
    }
    return Response.json({ success: true, persisted: true, metadataPersisted, dispatch, dispatchId: dispatch.service_order_id, scheduleId: dispatch.route_stop_id, deliveryMode: value.deliveryMode, messageStatus: "automatic_send_failed", messageCopiedByServer: false, ...manual, requestId }, { status: 201, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
  }
  return reply(503, "DISPATCH_DATABASE_ERROR", requestId, { phase: "dispatch_result", persisted: false, diagnosticCode: "EMPTY_DISPATCH_RESULT" });
}
