import { z } from "zod";
import { createTechnicianDispatch } from "@/domain/field-service/technician-dispatch";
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
  // Correlation supplied by the client for diagnostics. The server-generated
  // requestId remains authoritative and is returned in every response.
  requestId: z.string().uuid().optional(),
  // Cached clients used `whatsapp`; normalize it at the boundary.
  deliveryMode: z.preprocess((value) => value === "whatsapp" ? "automatic" : value, z.enum(["automatic", "manual"])).default("automatic"),
  idempotencyKey: z.string().trim().min(16).max(120).optional(),
});

const reply = (status: number, payload: Record<string, unknown>, requestId: string) => {
  const code = typeof payload.code === "string" ? payload.code : "DISPATCH_INTERNAL_ERROR";
  const phase = typeof payload.phase === "string" ? payload.phase : "request";
  return Response.json({
    success: false,
    requestId,
    ...payload,
    message: typeof payload.message === "string" ? payload.message : code,
    details: payload.details ?? { phase, diagnosticCode: payload.diagnosticCode ?? null },
  }, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    if (!hasSameOrigin(request)) return reply(403, { code: "ORIGIN_REJECTED", phase: "request_validation", persisted: false }, requestId);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, { code: "JSON_REQUIRED", phase: "request_validation", persisted: false }, requestId);

    const raw = await readLimitedBody(request, 8 * 1024);
    if (raw === null) return reply(413, { code: "PAYLOAD_TOO_LARGE", phase: "request_validation", persisted: false }, requestId);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply(400, { code: "INVALID_JSON", phase: "request_validation", persisted: false }, requestId);
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return reply(400, {
        code: "INVALID_DISPATCH",
        phase: "input_validation",
        persisted: false,
        details: { issues: parsed.error.issues.map((issue) => ({ path: issue.path, code: issue.code, message: issue.message })) },
      }, requestId);
    }
    if (new Date(parsed.data.plannedEndAt) <= new Date(parsed.data.plannedStartAt)) {
      return reply(400, { code: "INVALID_DISPATCH_WINDOW", phase: "input_validation", persisted: false, details: { field: "plannedEndAt", reason: "must_be_after_plannedStartAt" } }, requestId);
    }

    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return reply(401, { code: "AUTH_REQUIRED", phase: "authentication", persisted: false }, requestId);

    const outcome = await createTechnicianDispatch(parsed.data, {
      supabase,
      origin: new URL(request.url).origin,
      actorId: auth.user.id,
      requestId,
      clientRequestId: parsed.data.requestId,
    });
    if (!outcome.success) {
      const { httpStatus, ...payload } = outcome;
      return reply(httpStatus, payload, requestId);
    }
    return Response.json(outcome, {
      status: outcome.alreadyPersisted ? 200 : 201,
      headers: { "Cache-Control": "no-store", "X-Request-Id": requestId },
    });
  } catch (error) {
    console.error("[field-service/dispatch-v2] unhandled request failure", {
      requestId,
      code: error instanceof Error ? error.name : "UNKNOWN_ERROR",
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return reply(500, { code: "DISPATCH_INTERNAL_ERROR", phase: "unhandled", persisted: false, details: { phase: "unhandled" } }, requestId);
  }
}
