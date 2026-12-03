import { buildWhatsAppMessage } from "@/lib/field-service/whatsapp-message";
import { whatsappRecipient } from "@/lib/field-service/dispatch-sharing";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type TechnicianDispatchInput = {
  ticketId: string;
  technicianId: string;
  locationId: string;
  plannedStartAt: string;
  plannedEndAt: string;
  localContactName?: string;
  localContactPhone?: string;
  partnerWhatsapp?: string | null;
  partnerOrderNumber?: string | null;
  deliveryMode: "automatic" | "manual";
  idempotencyKey?: string;
  requestId?: string;
};

export type TechnicianDispatchContext = {
  supabase: Supabase;
  origin: string;
  actorId: string;
  requestId: string;
  clientRequestId?: string;
};

export type TechnicianDispatchRecord = {
  service_order_id: string;
  order_number: string;
  route_stop_id: string | null;
};

export type TechnicianDispatchSuccess = {
  success: true;
  persisted: true;
  metadataPersisted: boolean;
  dispatch: TechnicianDispatchRecord;
  dispatchId: string;
  scheduleId: string | null;
  technicianId: string;
  deliveryMode: "automatic" | "manual";
  messageStatus: "pending_manual_send" | "automatic_send_failed" | "message_generation_failed";
  messageText: string;
  messageError?: { code: string; diagnosticCode: string };
  accessUrl?: string;
  messageCopiedByServer: false;
  requestId: string;
  alreadyPersisted: boolean;
};

export type TechnicianDispatchFailure = {
  success: false;
  code: string;
  httpStatus: number;
  phase: string;
  persisted: boolean;
  requestId: string;
  message: string;
  details: { diagnosticCode?: string; clientRequestId?: string };
  diagnosticCode?: string;
  dispatchId?: string;
  scheduleId?: string | null;
  metadataPersisted?: boolean;
};

export type TechnicianDispatchOutcome = TechnicianDispatchSuccess | TechnicianDispatchFailure;

type TicketReference = {
  organization_id: string;
  ticket_number: string;
  title: string;
  requester_contact_name?: string | null;
  requester_contact_phone?: string | null;
};

type TechnicianReference = {
  id: string;
  organization_id: string;
  full_name: string;
  phone?: string | null;
  active: boolean;
  status: string;
};

type DispatchRpcRow = TechnicianDispatchRecord & {
  delivery_mode?: "automatic" | "manual";
  message_status?: "pending_manual_send" | "automatic_send_failed";
  dispatch_request_id?: string | null;
  already_persisted?: boolean;
};

export function isLegacySchemaError(error: { code?: string | null; message?: string | null } | null | undefined) {
  const value = `${error?.code ?? ""} ${error?.message ?? ""}`;
  return /column .* does not exist|relation .* does not exist|function .* does not exist|schema cache|PGRST202|PGRST204/i.test(value);
}

function failure(
  context: TechnicianDispatchContext,
  status: number,
  code: string,
  phase: string,
  extra: Partial<Omit<TechnicianDispatchFailure, "success" | "httpStatus" | "code" | "phase" | "requestId" | "message" | "details">> & { message?: string; details?: TechnicianDispatchFailure["details"] } = {},
): TechnicianDispatchFailure {
  const { message, details, ...rest } = extra;
  const diagnosticCode = rest.diagnosticCode;
  return {
    success: false,
    httpStatus: status,
    code,
    phase,
    requestId: context.requestId,
    persisted: false,
    message: message ?? code,
    details: details ?? { diagnosticCode, clientRequestId: context.clientRequestId },
    ...rest,
  };
}

function rowFromRpc(data: unknown): DispatchRpcRow | null {
  const candidate = Array.isArray(data) ? data[0] : data;
  if (!candidate || typeof candidate !== "object") return null;
  const value = candidate as Partial<DispatchRpcRow>;
  if (typeof value.service_order_id !== "string" || typeof value.order_number !== "string") return null;
  return {
    service_order_id: value.service_order_id,
    order_number: value.order_number,
    route_stop_id: typeof value.route_stop_id === "string" ? value.route_stop_id : null,
    delivery_mode: value.delivery_mode,
    message_status: value.message_status,
    dispatch_request_id: value.dispatch_request_id,
    already_persisted: value.already_persisted === true,
  };
}

async function createMessage(
  context: TechnicianDispatchContext,
  dispatch: TechnicianDispatchRecord,
  ticket: TicketReference,
  technician: TechnicianReference,
  input: TechnicianDispatchInput,
): Promise<{ success: true; accessUrl: string; messageText: string } | { success: false; code: string; diagnosticCode: string }> {
  const { data: accessData, error: accessError } = await context.supabase.rpc("create_service_order_partner_access", {
    target_service_order_id: dispatch.service_order_id,
    target_supplier_id: null,
    target_valid_for_minutes: 480,
  });
  const access = Array.isArray(accessData) ? accessData[0] : null;
  if (accessError || !access?.access_token || !access?.access_code) {
    console.error("[field-service/dispatch-v2] access generation failed", {
      requestId: context.requestId,
      clientRequestId: context.clientRequestId,
      code: accessError?.code,
      details: accessError?.details,
      hint: accessError?.hint,
      message: accessError?.message ?? "empty access result",
      serviceOrderId: dispatch.service_order_id,
    });
    return { success: false, code: "PARTNER_ACCESS_DATABASE_ERROR", diagnosticCode: accessError?.code ?? "EMPTY_RESULT" };
  }

  const { data: location, error: locationError } = await context.supabase
    .from("customer_locations")
    .select("name,street,street_number,complement,district,postal_code,city,state_code")
    .eq("id", input.locationId)
    .maybeSingle();
  if (locationError) {
    console.error("[field-service/dispatch-v2] location lookup failed", {
      requestId: context.requestId,
      clientRequestId: context.clientRequestId,
      code: locationError.code,
      details: locationError.details,
      hint: locationError.hint,
      message: locationError.message,
      locationId: input.locationId,
    });
    return { success: false, code: "DISPATCH_DATABASE_ERROR", diagnosticCode: locationError.code ?? "LOCATION_LOOKUP_FAILED" };
  }

  const phone = whatsappRecipient(input.partnerWhatsapp ?? technician.phone ?? "");
  if (!phone) return { success: false, code: "DISPATCH_PHONE_REQUIRED", diagnosticCode: "NO_VALID_WHATSAPP_RECIPIENT" };
  const accessUrl = `${context.origin}/field-service/partner/access#token=${encodeURIComponent(access.access_token)}&code=${encodeURIComponent(access.access_code)}`;
  const address = location
    ? `${location.name} · ${[location.street, location.street_number, location.complement, location.district, location.postal_code, location.city, location.state_code].filter(Boolean).join(", ")}`
    : null;
  const messageText = buildWhatsAppMessage({
    technicianName: technician.full_name,
    ticketNumber: ticket.ticket_number,
    orderNumber: dispatch.order_number,
    partnerOrderNumber: input.partnerOrderNumber ?? null,
    requesterName: ticket.requester_contact_name,
    requesterPhone: ticket.requester_contact_phone,
    address,
    scheduledAt: input.plannedStartAt,
    description: ticket.title,
    accessUrl,
  });
  return { success: true, accessUrl, messageText };
}

function mapRpcError(context: TechnicianDispatchContext, error: { code?: string | null; message?: string | null } | null, phase: string): TechnicianDispatchFailure {
  const message = error?.message ?? "";
  if (error?.code === "42501") return failure(context, 403, "DISPATCH_RLS_DENIED", phase, { persisted: false, diagnosticCode: error.code });
  if (message.includes("FIELD_DISPATCH_INVALID_DELIVERY_MODE")) return failure(context, 422, "DISPATCH_INVALID_DELIVERY_MODE", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_INVALID_WINDOW")) return failure(context, 422, "DISPATCH_INVALID_WINDOW", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_NOT_AUTHORIZED")) return failure(context, 403, "DISPATCH_NOT_AUTHORIZED", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_INVALID_TICKET_STATE")) return failure(context, 409, "DISPATCH_STATE_CONFLICT", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_INVALID_TECHNICIAN") || message.includes("FIELD_DISPATCH_INVALID_LOCATION")) return failure(context, 422, "DISPATCH_REFERENCE_INVALID", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_PARTNER_WHATSAPP_REQUIRED")) return failure(context, 422, "PARTNER_WHATSAPP_REQUIRED", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_PARTNER_SCHEMA_UNAVAILABLE")) return failure(context, 503, "DISPATCH_SCHEMA_UNAVAILABLE", phase, { persisted: false, diagnosticCode: "PARTNER_DISPATCH_RPC_UNAVAILABLE" });
  if (message.includes("FIELD_DISPATCH_SCHEDULE_CONFLICT")) return failure(context, 409, "SCHEDULE_CONFLICT", phase, { persisted: false });
  if (message.includes("FIELD_DISPATCH_ORDER_ALREADY_EXISTS")) return failure(context, 409, "DISPATCH_STATE_CONFLICT", phase, { persisted: false, diagnosticCode: "ORDER_ALREADY_EXISTS" });
  if (message.includes("FIELD_DISPATCH_METADATA_NOT_PERSISTED")) return failure(context, 503, "DISPATCH_METADATA_UNAVAILABLE", phase, { persisted: true, diagnosticCode: error?.code ?? "NO_ROW_UPDATED" });
  return failure(context, 503, "DISPATCH_DATABASE_ERROR", phase, { persisted: false, diagnosticCode: error?.code ?? "RPC_FAILED" });
}

export async function createTechnicianDispatch(
  input: TechnicianDispatchInput,
  context: TechnicianDispatchContext,
): Promise<TechnicianDispatchOutcome> {
  if (new Date(input.plannedEndAt) <= new Date(input.plannedStartAt)) return failure(context, 422, "DISPATCH_INVALID_WINDOW", "input_validation", { persisted: false });

  const { data: ticket, error: ticketError } = await context.supabase
    .from("tickets")
     .select("organization_id,ticket_number,title,requester_contact_name,requester_contact_phone")
    .eq("id", input.ticketId)
    .maybeSingle();
  if (ticketError || !ticket) {
    console.error("[field-service/dispatch-v2] ticket lookup failed", { requestId: context.requestId, code: ticketError?.code, message: ticketError?.message ?? "ticket not found", ticketId: input.ticketId });
    if (ticketError?.code === "42501") return failure(context, 403, "DISPATCH_RLS_DENIED", "ticket_validation", { persisted: false, diagnosticCode: ticketError.code });
    return failure(context, 409, "DISPATCH_STATE_CONFLICT", "ticket_validation", { persisted: false, diagnosticCode: ticketError?.code ?? "TICKET_NOT_FOUND" });
  }
  const ticketReference = ticket as TicketReference;

  const { data: technician, error: technicianError } = await context.supabase
    .from("technicians")
    .select("id,organization_id,full_name,phone,active,status")
    .eq("id", input.technicianId)
    .eq("organization_id", ticketReference.organization_id)
    .maybeSingle();
  if (technicianError || !technician || !technician.active || ["OFFLINE", "UNAVAILABLE", "VACATION"].includes(technician.status)) {
    if (technicianError?.code === "42501") return failure(context, 403, "DISPATCH_RLS_DENIED", "technician_validation", { persisted: false, diagnosticCode: technicianError.code });
    return failure(context, 422, "DISPATCH_REFERENCE_INVALID", "technician_validation", { persisted: false, diagnosticCode: technicianError?.code ?? "TECHNICIAN_NOT_ELIGIBLE" });
  }
  const technicianReference = technician as TechnicianReference;

  const { data: mapping, error: mappingError } = await context.supabase
    .from("field_service_technicians")
    .select("id,active,technician_type")
    .eq("organization_id", ticketReference.organization_id)
    .eq("operational_technician_id", input.technicianId)
    .maybeSingle();
  if (mappingError && !isLegacySchemaError(mappingError)) {
    if (mappingError.code === "42501") return failure(context, 403, "DISPATCH_RLS_DENIED", "technician_mapping", { persisted: false, diagnosticCode: mappingError.code });
    return failure(context, 503, "DISPATCH_MAPPING_UNAVAILABLE", "technician_mapping", { persisted: false, diagnosticCode: mappingError.code ?? "MAPPING_LOOKUP_FAILED" });
  }
  if (mapping && !mapping.active) return failure(context, 422, "DISPATCH_REFERENCE_INVALID", "technician_mapping", { persisted: false, diagnosticCode: "TECHNICIAN_MAPPING_INACTIVE" });
  const isPartner = mapping?.technician_type === "partner";
  if (input.deliveryMode === "manual" && !whatsappRecipient(input.partnerWhatsapp ?? technicianReference.phone ?? "")) {
    return failure(context, 422, "DISPATCH_PHONE_REQUIRED", "message_validation", { persisted: false });
  }

  const rpcArgs = {
    target_ticket_id: input.ticketId,
    target_technician_id: input.technicianId,
    target_location_id: input.locationId,
    target_planned_start_at: input.plannedStartAt,
    target_planned_end_at: input.plannedEndAt,
    target_local_contact_name: input.localContactName ?? null,
    target_local_contact_phone: input.localContactPhone ?? null,
    target_delivery_mode: input.deliveryMode,
    target_dispatch_request_id: input.idempotencyKey ?? null,
    target_partner_whatsapp: isPartner ? input.partnerWhatsapp ?? null : null,
    target_partner_order_number: isPartner ? input.partnerOrderNumber ?? null : null,
  };
  const { data: rpcData, error: rpcError } = await context.supabase.rpc("create_technician_dispatch", rpcArgs);
  if (rpcError && isLegacySchemaError(rpcError)) {
    // A production database that has not received the additive migration is
    // explicitly reported. The old route is not silently reintroduced here.
    return failure(context, 503, "DISPATCH_SCHEMA_UNAVAILABLE", "dispatch_command", { persisted: false, diagnosticCode: rpcError.code ?? "CREATE_TECHNICIAN_DISPATCH_UNAVAILABLE" });
  }
  if (rpcError) return mapRpcError(context, rpcError, "dispatch_command");

  const row = rowFromRpc(rpcData);
  if (!row) return failure(context, 503, "DISPATCH_DATABASE_ERROR", "dispatch_command", { persisted: false, diagnosticCode: "EMPTY_DISPATCH_RESULT" });
  const dispatch: TechnicianDispatchRecord = { service_order_id: row.service_order_id, order_number: row.order_number, route_stop_id: row.route_stop_id };
  const alreadyPersisted = row.already_persisted === true;
  const metadataPersisted = true;

  // Persistence is the authoritative operation. Message/access generation is
  // deliberately performed after the transaction and can never turn a saved
  // dispatch into a false database failure.
  if (input.deliveryMode === "manual") {
    const { error: auditError } = await context.supabase.from("audit_logs").insert({
      organization_id: ticketReference.organization_id,
      actor_id: context.actorId,
      action: "FIELD_DISPATCH_MANUAL_DELIVERY",
      entity_type: "service_order",
      entity_id: dispatch.service_order_id,
      after_value: {
        delivery_mode: "manual",
        message_status: "pending_manual_send",
        request_id: context.requestId,
        template_version: "field-service-whatsapp-v1",
      },
      source: "WEB",
    });
    if (auditError) console.error("[field-service/dispatch-v2] manual audit failed", { requestId: context.requestId, code: auditError.code, message: auditError.message });
  }

  const message = await createMessage(context, dispatch, ticketReference, technicianReference, input);
  if (!message.success) {
    return {
      success: true,
      persisted: true,
      metadataPersisted,
      dispatch,
      dispatchId: dispatch.service_order_id,
      scheduleId: dispatch.route_stop_id,
      technicianId: input.technicianId,
      deliveryMode: input.deliveryMode,
      messageStatus: "message_generation_failed",
      messageText: "",
      messageError: { code: message.code, diagnosticCode: message.diagnosticCode },
      messageCopiedByServer: false,
      requestId: context.requestId,
      alreadyPersisted,
    };
  }

  return {
    success: true,
    persisted: true,
    metadataPersisted,
    dispatch,
    dispatchId: dispatch.service_order_id,
    scheduleId: dispatch.route_stop_id,
    technicianId: input.technicianId,
    deliveryMode: input.deliveryMode,
    messageStatus: input.deliveryMode === "manual" ? "pending_manual_send" : "automatic_send_failed",
    accessUrl: message.accessUrl,
    messageText: message.messageText,
    messageCopiedByServer: false,
    requestId: context.requestId,
    alreadyPersisted,
  };
}
