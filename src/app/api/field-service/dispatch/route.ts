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

const reply = (status: number, code: string) => Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  if (!hasSameOrigin(request)) return reply(403, "ORIGIN_REJECTED");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED");
  const raw = await readLimitedBody(request, 8 * 1024);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE");
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON"); }
  const parsed = schema.safeParse(input);
  if (!parsed.success || new Date(parsed.data.plannedEndAt) <= new Date(parsed.data.plannedStartAt)) return reply(400, "INVALID_DISPATCH");

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return reply(401, "AUTH_REQUIRED");
  const value = parsed.data;
  const { data: ticketReference, error: ticketReferenceError } = await supabase
    .from("tickets")
    .select("organization_id")
    .eq("id", value.ticketId)
    .maybeSingle();
  if (ticketReferenceError || !ticketReference) return reply(409, "DISPATCH_STATE_CONFLICT");

  const { data: operationalTechnician, error: operationalTechnicianError } = await supabase
    .from("technicians")
    .select("id, organization_id, full_name, email, phone, employment_type, active, status")
    .eq("id", value.technicianId)
    .eq("organization_id", ticketReference.organization_id)
    .maybeSingle();
  if (operationalTechnicianError || !operationalTechnician || !operationalTechnician.active || ["OFFLINE", "UNAVAILABLE", "VACATION"].includes(operationalTechnician.status)) return reply(422, "DISPATCH_REFERENCE_INVALID");

  const { data: technicianMapping, error: technicianMappingError } = await supabase
    .from("field_service_technicians")
    .select("id, active")
    .eq("organization_id", ticketReference.organization_id)
    .eq("operational_technician_id", value.technicianId)
    .maybeSingle();
  if (technicianMappingError) {
    const message = technicianMappingError.message ?? "";
    console.error("[field-service/dispatch] technician mapping lookup failed", { requestId, code: technicianMappingError.code, message });
    // Older production databases may not have the additive mapping table yet.
    // In that case the atomic dispatch RPC remains the source of truth.
    if (!/relation .*field_service_technicians.*does not exist|column .*operational_technician_id.*does not exist/i.test(message)) {
      return reply(503, "DISPATCH_MAPPING_UNAVAILABLE");
    }
  }
  if (technicianMapping && !technicianMapping.active) return reply(422, "DISPATCH_REFERENCE_INVALID");
  // A missing mapping is a legacy-data condition, not a reason to block a
  // dispatcher. The authenticated dispatcher is allowed to execute the
  // atomic dispatch RPC, while creation/repair of the administrative mapping
  // remains restricted to its owner/admin workflow. An explicit inactive
  // mapping is still respected above.

  let { data, error } = await supabase.rpc("dispatch_ticket_to_field", {
    target_ticket_id: value.ticketId,
    target_technician_id: value.technicianId,
    target_location_id: value.locationId,
    target_planned_start_at: value.plannedStartAt,
    target_planned_end_at: value.plannedEndAt,
    target_local_contact_name: value.localContactName ?? null,
    target_local_contact_phone: value.localContactPhone ?? null,
    target_partner_whatsapp: value.partnerWhatsapp ?? null,
    target_partner_order_number: value.partnerOrderNumber ?? null,
  });
  // Keep dispatch operational while an older production database still has
  // the pre-partner seven-argument RPC installed. The additive migration will
  // switch this path back to the full payload automatically.
  if (error && /function .*dispatch_ticket_to_field.*does not exist|could not find the function/i.test(error.message)) {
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
  const dispatch = Array.isArray(data) ? data[0] : null;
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
    if (message.includes("SCHEDULE_CONFLICT")) return reply(409, "SCHEDULE_CONFLICT");
    if (message.includes("ORDER_ALREADY_EXISTS") || message.includes("INVALID_TICKET_STATE")) return reply(409, "DISPATCH_STATE_CONFLICT");
    if (message.includes("NOT_AUTHORIZED")) return reply(403, "DISPATCH_NOT_AUTHORIZED");
    if (message.includes("INVALID_TECHNICIAN") || message.includes("INVALID_LOCATION") || message.includes("INVALID_WINDOW")) return reply(422, "DISPATCH_REFERENCE_INVALID");
    if (message.includes("PARTNER_WHATSAPP_REQUIRED")) return reply(422, "PARTNER_WHATSAPP_REQUIRED");
    return reply(503, "DISPATCH_DATABASE_ERROR");
  }
  return Response.json({ dispatch, requestId }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
