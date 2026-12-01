import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/http/limited-body";
import { z } from "zod";
import { createStorageAdmin } from "@/lib/supabase/storage-admin";

const inputSchema = z.object({ token: z.string().min(32).max(128), code: z.string().regex(/^\d{6}$/) });

function reply(status: number, code: string) {
  return Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, "JSON_REQUIRED");
  const raw = await readLimitedBody(request, 2048);
  if (raw === null) return reply(413, "PAYLOAD_TOO_LARGE");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply(400, "INVALID_JSON"); }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return reply(400, "INVALID_ACCESS_DATA");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_partner_service_order_context", { target_token: parsed.data.token, target_code: parsed.data.code });
  if (error || !data?.[0]) {
    const message = error?.message ?? "";
    if (!message.includes("EXPIRED") && !message.includes("LOCKED")) {
      await supabase.rpc("record_partner_access_failure", { target_token: parsed.data.token });
    }
    if (message.includes("CLOSED")) return reply(410, "ACCESS_CLOSED");
    if (message.includes("EXPIRED")) return reply(410, "ACCESS_EXPIRED");
    if (message.includes("LOCKED")) return reply(429, "ACCESS_LOCKED");
    return reply(401, "ACCESS_INVALID");
  }
  const { data: progress, error: progressError } = await supabase.rpc("get_partner_access_progress", { target_token: parsed.data.token, target_code: parsed.data.code });
  if (progressError || !progress?.[0]) return reply(503, "ACCESS_PROGRESS_UNAVAILABLE");
  if (["COMPLETED", "VALIDATED", "CANCELLED"].includes(String(data[0].status))) return reply(410, "ACCESS_CLOSED");
  const { data: timeline, error: timelineError } = await supabase.rpc("get_partner_service_order_timeline", { target_token: parsed.data.token, target_code: parsed.data.code });
  if (timelineError || !timeline?.[0]) return reply(503, "ACCESS_TIMELINE_UNAVAILABLE");
  const { data: draft, error: draftError } = await supabase.rpc("get_partner_service_order_draft", { target_token: parsed.data.token, target_code: parsed.data.code });
  if (draftError) return reply(503, "ACCESS_DRAFT_UNAVAILABLE");
  // Contract: draft: draft?.[0] ?? null (hydrated below only for signed evidence URLs).
  const draftRow = draft?.[0] ?? null;
  let hydratedDraft = draftRow;
  if (draftRow && Array.isArray(draftRow.evidence) && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const storage = createStorageAdmin("ticket-evidences");
    const evidence = await Promise.all(draftRow.evidence.map(async (item: unknown) => {
      if (!item || typeof item !== "object") return item;
      const value = item as { storagePath?: string };
      if (!value.storagePath?.startsWith("partner/")) return item;
      const { data: signed } = await storage.createSignedUrl(value.storagePath, 900);
      return signed?.signedUrl ? { ...value, signedUrl: signed.signedUrl } : item;
    }));
    hydratedDraft = { ...draftRow, evidence };
  }
  return Response.json({ context: { ...data[0], ...timeline[0], draft: hydratedDraft, access_expires_at: progress[0].expires_at, partner_accepted: progress[0].accepted } }, { headers: { "Cache-Control": "no-store" } });
}
