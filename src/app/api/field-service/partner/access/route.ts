import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/http/limited-body";
import { hasSameOrigin } from "@/lib/http/same-origin";

const schema = z.object({
  serviceOrderId: z.string().uuid(),
  supplierId: z.string().uuid().nullable().optional(),
  validForMinutes: z.number().int().min(15).max(10_080).default(480),
});

const reply = (status: number, code: string, requestId: string, extra: Record<string, unknown> = {}) => Response.json({ success: false, code, requestId, ...extra }, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });

function canonicalAppOrigin(request: Request): string {
  const configured = process.env.ONEIT_APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      return url.origin;
    } catch {
      // Fall back to the request origin if an invalid deployment value was supplied.
    }
  }
  return new URL(request.url).origin;
}

/** Emite um único acesso temporário para a OS. A função do banco revoga o link anterior. */
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  if (!hasSameOrigin(request)) return reply(403, "ORIGIN_REJECTED", requestId, { phase: "origin" });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED", requestId, { phase: "content_type" });
  const raw = await readLimitedBody(request, 2 * 1024);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE", requestId, { phase: "body" });
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON", requestId, { phase: "json" }); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return reply(400, "INVALID_PARTNER_ACCESS", requestId, { phase: "validation" });

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return reply(401, "AUTH_REQUIRED", requestId, { phase: "authentication" });

  const { data, error } = await supabase.rpc("create_service_order_partner_access", {
    target_service_order_id: parsed.data.serviceOrderId,
    target_supplier_id: parsed.data.supplierId ?? null,
    // A validade é definida pelo ciclo de vida da OS no banco. O campo é
    // aceito apenas por compatibilidade com clientes antigos.
    target_valid_for_minutes: parsed.data.validForMinutes,
  });
  const access = Array.isArray(data) ? data[0] : null;
  if (error || !access) {
    const message = error?.message ?? "";
    console.error("[field-service/partner/access] RPC failed", {
      requestId,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      message,
      serviceOrderId: parsed.data.serviceOrderId,
    });
    if (message.includes("NOT_AUTHORIZED")) return reply(403, "PARTNER_ACCESS_NOT_AUTHORIZED", requestId, { phase: "access_rpc", diagnosticCode: error?.code ?? "RPC_ERROR" });
    if (message.includes("INVALID_ORDER_STATE")) return reply(409, "PARTNER_ACCESS_INVALID_ORDER_STATE", requestId, { phase: "access_rpc", diagnosticCode: error?.code ?? "RPC_ERROR" });
    return reply(503, "PARTNER_ACCESS_DATABASE_ERROR", requestId, { phase: "access_rpc", diagnosticCode: error?.code ?? "RPC_ERROR" });
  }
  const accessUrl = `${canonicalAppOrigin(request)}/field-service/partner/access#token=${encodeURIComponent(access.access_token)}&code=${encodeURIComponent(access.access_code)}`;
  return Response.json({
    access: {
      id: access.access_id,
      token: access.access_token,
      code: access.access_code,
      accessUrl,
      validForMinutes: parsed.data.validForMinutes,
    },
  }, { status: 201, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
}
