import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/http/limited-body";
import { hasSameOrigin } from "@/lib/http/same-origin";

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
});

const reply = (status: number, code: string, requestId: string, stage: string, details?: Record<string, unknown>) => Response.json({
  success: false,
  code,
  requestId,
  stage,
  message: code,
  ...(details ? { details } : {}),
}, { status, headers: { "Cache-Control": "no-store", "X-Request-ID": requestId } });

export async function POST(request: Request) {
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  if (!hasSameOrigin(request)) return reply(403, "ORIGIN_REJECTED", requestId, "origin");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED", requestId, "content_type");
  const raw = await readLimitedBody(request, 8 * 1024);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE", requestId, "body");
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON", requestId, "body"); }
  const parsed = schema.safeParse(input);
  if (!parsed.success || new Date(parsed.data.plannedEndAt) <= new Date(parsed.data.plannedStartAt)) return reply(400, "INVALID_DISPATCH", requestId, "validation");

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return reply(401, "AUTH_REQUIRED", requestId, "authentication", authError ? { code: authError.code, message: authError.message } : undefined);
  const value = parsed.data;
  const { data: ticketReference, error: ticketReferenceError } = await supabase
    .from("tickets")
    .select("organization_id")
    .eq("id", value.ticketId)
    .maybeSingle();
  if (ticketReferenceError || !ticketReference) return reply(ticketReferenceError ? 503 : 409, ticketReferenceError ? "TICKET_LOOKUP_FAILED" : "DISPATCH_STATE_CONFLICT", requestId, "ticket_lookup", ticketReferenceError ? { code: ticketReferenceError.code, message: ticketReferenceError.message } : undefined);

  const { data: operationalTechnician, error: operationalTechnicianError } = await supabase
    .from("technicians")
    .select("id, organization_id, full_name, email, phone, employment_type, active, status")
    .eq("id", value.technicianId)
    .eq("organization_id", ticketReference.organization_id)
    .maybeSingle();
  if (operationalTechnicianError || !operationalTechnician || !operationalTechnician.active || ["OFFLINE", "UNAVAILABLE", "VACATION"].includes(operationalTechnician.status)) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, "technician_lookup", operationalTechnicianError ? { code: operationalTechnicianError.code, message: operationalTechnicianError.message } : undefined);

  // Administrative mapping is authoritative when present. A missing mapping is a legacy-data condition,
  // so legacy operational
  // technicians may still be dispatched without a mapping, but an explicit
  // inactive mapping must never be bypassed.
  const { data: technicianMapping, error: technicianMappingError } = await supabase
    .from("field_service_technicians")
    .select("id, active")
    .eq("organization_id", ticketReference.organization_id)
    .eq("operational_technician_id", value.technicianId)
    .maybeSingle();
  if (technicianMappingError) return reply(503, "DISPATCH_UNAVAILABLE", requestId, "technician_mapping", { code: technicianMappingError.code, message: technicianMappingError.message });
  if (technicianMapping && !technicianMapping.active) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, "technician_mapping");

  // Internal technicians must use the baseline seven-argument RPC. The
  // partner overload is optional and is only valid when partner-specific
  // data was supplied. Calling the nine-argument overload for every dispatch
  // made ordinary technician assignment fail on production schemas that only
  // expose the baseline function, while resend (which starts from an existing
  // service order) continued to work.
  const dispatchArgs = {
    target_ticket_id: value.ticketId,
    target_technician_id: value.technicianId,
    target_location_id: value.locationId,
    target_planned_start_at: value.plannedStartAt,
    target_planned_end_at: value.plannedEndAt,
    target_local_contact_name: value.localContactName ?? null,
    target_local_contact_phone: value.localContactPhone ?? null,
  };
  const partnerDispatch = Boolean(value.partnerWhatsapp?.trim() || value.partnerOrderNumber?.trim());
  // The production schema contains both the seven-argument baseline RPC and
  // the nine-argument partner overload with defaults. PostgREST cannot
  // disambiguate a seven-argument JSON call in that situation (PGRST203), so
  // always pass the complete nine-argument signature explicitly. The partner
  // function delegates to the baseline implementation for internal techs.
  const { data, error } = await supabase.rpc("dispatch_ticket_to_field", {
    ...dispatchArgs,
    target_partner_whatsapp: partnerDispatch ? value.partnerWhatsapp ?? null : null,
    target_partner_order_number: partnerDispatch ? value.partnerOrderNumber ?? null : null,
  });
  const dispatch = Array.isArray(data) ? data[0] : data && typeof data === "object" ? data : null;
  if (error || !dispatch) {
    const message = error?.message ?? "";
    if (message.includes("SCHEDULE_CONFLICT")) return reply(409, "SCHEDULE_CONFLICT", requestId, "rpc", { code: error?.code, message });
    if (message.includes("ORDER_ALREADY_EXISTS") || message.includes("INVALID_TICKET_STATE")) return reply(409, "DISPATCH_STATE_CONFLICT", requestId, "rpc", { code: error?.code, message });
    if (message.includes("NOT_AUTHORIZED")) return reply(403, "DISPATCH_NOT_AUTHORIZED", requestId, "rpc", { code: error?.code, message });
    if (message.includes("INVALID_TECHNICIAN") || message.includes("INVALID_LOCATION") || message.includes("INVALID_WINDOW")) return reply(422, "DISPATCH_REFERENCE_INVALID", requestId, "rpc", { code: error?.code, message });
    if (message.includes("PARTNER_WHATSAPP_REQUIRED")) return reply(422, "PARTNER_WHATSAPP_REQUIRED", requestId, "rpc", { code: error?.code, message });
    return reply(503, "DISPATCH_UNAVAILABLE", requestId, "rpc", { code: error?.code, message: message || "RPC returned no dispatch row" });
  }
  return Response.json({
    success: true,
    persisted: true,
    requestId,
    dispatchId: dispatch.service_order_id,
    scheduleId: dispatch.route_stop_id,
    dispatch,
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
