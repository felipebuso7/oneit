import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/http/limited-body";
import { z } from "zod";
import { calculateRoadDistance } from "@/lib/geo/road-routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { reverseGeocode } from "@/lib/geo/reverse-geocode";

const inputSchema = z.object({
  token: z.string().min(32).max(128),
  code: z.string().regex(/^\d{6}$/),
  event: z.enum(["ACCEPT", "TRAVEL_STARTED", "CHECK_IN", "CHECK_OUT", "SUBMIT"]),
  location: z.object({ latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180), accuracy: z.number().finite().min(0).max(100000), capturedAt: z.string().datetime({ offset: true }).optional() }).nullable().optional(),
  report: z.string().max(10000).optional(),
  evidence: z.array(z.object({ name: z.string().trim().min(1).max(180), storagePath: z.string().regex(/^partner\/[0-9a-f-]+\/[0-9a-f-]+\.(jpg|png|webp)$/i), mime: z.enum(["image/jpeg", "image/png", "image/webp"]), size: z.number().int().positive().max(4 * 1024 * 1024) })).max(8).optional(),
  signatureName: z.string().trim().min(2).max(160).optional(),
  signatureDataUrl: z.string().max(262144).regex(/^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/).optional(),
});

function reply(status: number, code: string) {
  return Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
}

function safeRpcCode(message: string, providerCode?: string | null) {
  const value = `${message} ${providerCode ?? ""}`;
  return value.match(/PARTNER_[A-Z0-9_]+|FIELD_[A-Z0-9_]+|PGRST\d{3}|235\d{2}/)?.[0] ?? null;
}

function correlationId(request: Request) {
  return request.headers.get("x-request-id")?.slice(0, 80) || crypto.randomUUID();
}

function mapRpcError(message: string): { status: number; code: string } {
  if (message.includes("EXPIRED")) return { status: 410, code: "ACCESS_EXPIRED" };
  if (message.includes("LOCKED")) return { status: 429, code: "ACCESS_LOCKED" };
  if (message.includes("PARTNER_ACCESS_INVALID")) return { status: 401, code: "ACCESS_INVALID" };
  if (message.includes("INVALID_STATE")) return { status: 409, code: "EVENT_INVALID_STATE" };
  if (message.includes("LOCATION_INVALID")) return { status: 422, code: "LOCATION_INVALID" };
  if (message.includes("REPORT_INVALID") || message.includes("EVIDENCE_INVALID") || message.includes("EVIDENCE_REQUIRED") || message.includes("SIGNATURE_INVALID") || message.includes("SIGNATURE_REQUIRED") || message.includes("SUBMISSION_REQUIRED")) return { status: 422, code: "EVENT_DATA_INVALID" };
  return { status: 503, code: "EVENT_PERSISTENCE_UNAVAILABLE" };
}

export async function POST(request: Request) {
  const requestId = correlationId(request);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED");
  // Fotos são enviadas previamente ao storage privado; este comando aceita só metadados e assinatura.
  const raw = await readLimitedBody(request, 256 * 1024);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON"); }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return reply(400, "INVALID_EVENT_DATA");
  const supabase = await createClient();
  const { error } = parsed.data.event === "ACCEPT"
    ? await supabase.rpc("accept_partner_service_order", {
      target_token: parsed.data.token,
      target_code: parsed.data.code,
    })
    : parsed.data.event === "CHECK_OUT"
      ? await supabase.rpc("complete_partner_service_order_checkout", {
        target_token: parsed.data.token,
        target_code: parsed.data.code,
      })
      : await supabase.rpc("submit_partner_service_order_event", {
      target_token: parsed.data.token,
      target_code: parsed.data.code,
      target_event: parsed.data.event,
      target_location: parsed.data.location ?? null,
      target_report: parsed.data.report ?? null,
      target_evidence: parsed.data.evidence ?? [],
      target_signature_name: parsed.data.signatureName ?? null,
      target_signature_data_url: parsed.data.signatureDataUrl ?? null,
    });
  if (error) {
    const message = error.message ?? "";
    // Keep the browser response intentionally generic, but retain the exact
    // database/RPC signal in server logs so persistence failures are actionable.
    console.error("field_service_partner_event_failed", {
      requestId,
      event: parsed.data.event,
      rpcCode: error.code ?? null,
      rpcHint: error.hint ?? null,
      rpcDetails: error.details ?? null,
    });
    if (message.includes("INVALID_STATE")) {
      // Se a resposta foi perdida depois do commit, uma nova tentativa não
      // deve obrigar o técnico a repetir a etapa. Só tratamos como sucesso
      // quando o mesmo acesso já deixou a OS exatamente no estado esperado.
      const expectedStatus = parsed.data.event === "TRAVEL_STARTED" ? "TRAVELING" : parsed.data.event === "CHECK_IN" ? "CHECKED_IN" : parsed.data.event === "SUBMIT" ? "IN_SERVICE" : parsed.data.event === "CHECK_OUT" ? "COMPLETED" : null;
      if (expectedStatus) {
        const { data: context } = await supabase.rpc("get_partner_service_order_context", { target_token: parsed.data.token, target_code: parsed.data.code });
        if (context?.[0]?.status === expectedStatus) return Response.json({ ok: true, replayed: true }, { headers: { "Cache-Control": "no-store" } });
      }
      return reply(409, "EVENT_INVALID_STATE");
    }
    // A mobile timeout can arrive after PostgreSQL committed the checkout.
    // Confirm the authoritative state before returning an error, so retrying
    // never forces a duplicate submission or loses the technician's form.
    if (parsed.data.event === "CHECK_OUT") {
      const { data: context } = await supabase.rpc("get_partner_service_order_context", {
        target_token: parsed.data.token,
        target_code: parsed.data.code,
      });
      if (context?.[0]?.status === "COMPLETED") {
        return Response.json({ ok: true, replayed: true }, { headers: { "Cache-Control": "no-store" } });
      }
    }
    if (message.includes("REPORT_INVALID") || message.includes("EVIDENCE_INVALID") || message.includes("EVIDENCE_REQUIRED") || message.includes("SIGNATURE_INVALID") || message.includes("SIGNATURE_REQUIRED") || message.includes("SUBMISSION_REQUIRED")) return reply(422, "EVENT_DATA_INVALID");
    const mapped = mapRpcError(`${message} ${error.code ?? ""}`);
    // Keep the public response non-sensitive, but include a stable database
    // code so field support can identify the failing constraint/transition.
    const diagnosticCode = safeRpcCode(message, error.code);
    return reply(mapped.status, diagnosticCode ? `${mapped.code}:${diagnosticCode}` : mapped.code);
  }
  if (parsed.data.event === "CHECK_IN") {
    const { data: points } = await supabase.rpc("get_partner_route_points", { target_token: parsed.data.token, target_code: parsed.data.code });
    const point = points?.[0] as { origin_latitude: number; origin_longitude: number; destination_latitude: number; destination_longitude: number } | undefined;
    if (point) {
      const route = await calculateRoadDistance({ latitude: Number(point.origin_latitude), longitude: Number(point.origin_longitude) }, { latitude: Number(point.destination_latitude), longitude: Number(point.destination_longitude) });
      if (route) {
        try {
          const admin = createAdminClient();
          const { error: metricError } = await admin.rpc("record_partner_road_distance", { target_token: parsed.data.token, target_code: parsed.data.code, target_distance_m: Math.round(route.distanceMeters), target_provider: route.provider, target_profile: route.profile });
          if (metricError) console.error("field_service_road_distance_persist_failed", { requestId, rpcCode: metricError.code ?? null });
        } catch (error) {
          console.error("field_service_road_distance_provider_not_configured", { requestId, error: error instanceof Error ? error.message : "unknown" });
        }
      }
    }
  }
  if (parsed.data.location && ["TRAVEL_STARTED", "CHECK_IN", "CHECK_OUT"].includes(parsed.data.event)) {
    try {
      const contextResult = await supabase.rpc("get_partner_service_order_context", { target_token: parsed.data.token, target_code: parsed.data.code });
      const serviceOrderId = (contextResult.data?.[0] as { service_order_id?: string } | undefined)?.service_order_id;
      if (serviceOrderId) {
        const address = await reverseGeocode(parsed.data.location.latitude, parsed.data.location.longitude);
        const admin = createAdminClient();
        const { data: eventRow } = await admin.from("service_order_location_events").select("id").eq("service_order_id", serviceOrderId).eq("event_type", parsed.data.event).order("received_at", { ascending: false }).limit(1).maybeSingle();
        if (eventRow?.id) await admin.from("service_order_location_events").update({ address_data: address?.address ?? null, address_provider: address?.provider ?? null, address_status: address ? "RESOLVED" : "UNAVAILABLE" }).eq("id", eventRow.id);
      }
    } catch (error) { console.error("field_service_reverse_geocode_failed", { requestId, error: error instanceof Error ? error.message : "unknown" }); }
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
