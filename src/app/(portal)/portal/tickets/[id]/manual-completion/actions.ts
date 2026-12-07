"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/current-user";

const materialSchema = z.array(z.object({
  id: z.uuid(), unit: z.string().min(1).max(100),
  quantity: z.string().regex(/^\d+(\.\d{1,3})?$/).refine((value) => Number(value) > 0 && Number(value) <= 100000),
})).max(30);

const schema = z.object({
  ticketId: z.uuid(), orderId: z.uuid(), version: z.coerce.number().int().positive(),
  finishedAt: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/),
  result: z.string().trim().min(3).max(300), execution: z.string().trim().min(10).max(4000),
  reason: z.string().trim().min(10).max(2000), customerConfirmation: z.string().trim().min(3).max(300),
  cause: z.string().max(800), solution: z.string().max(800), notes: z.string().max(800), pending: z.string().max(800),
  returnRequired: z.enum(["yes", "no"]), finalStatus: z.literal("TECHNICALLY_COMPLETED"),
});

const evidenceSchema = z.array(z.object({
  storagePath: z.string().max(300), name: z.string().min(1).max(255),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
})).max(8);

export async function uploadManualEvidence(orderId: string, form: FormData) {
  const photo = form.get("photo");
  if (!z.uuid().safeParse(orderId).success || !(photo instanceof File) || photo.size < 1 || photo.size > 4194304
    || !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) return null;
  const { supabase, user } = await requireUser();
  const path = `manual/${user.id}/${orderId}/${crypto.randomUUID()}`;
  const { error } = await supabase.storage.from("ticket-evidences").upload(path, photo, { contentType: photo.type, upsert: false });
  return error ? null : { storagePath: path, name: photo.name.slice(0, 255), mimeType: photo.type };
}

export async function submitManualCompletion(form: FormData): Promise<{ error?: string; redirectTo?: string }> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  let materials;
  try { materials = materialSchema.parse(JSON.parse(String(form.get("materials")))); }
  catch { return { error: "Confira os materiais e as quantidades informadas." }; }
  if (!parsed.success || form.get("confirmed") !== "yes") return { error: "Revise os campos obrigatórios e confirme a conclusão." };
  if (new Set(materials.map((item) => item.id)).size !== materials.length) return { error: "Informe cada material apenas uma vez." };
  let evidence;
  try { evidence = evidenceSchema.parse(JSON.parse(String(form.get("evidence")))); }
  catch { return { error: "Confira as evidências anexadas." }; }
  const { ticketId, orderId, version, finishedAt, ...details } = parsed.data;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("submit_manual_field_completion", {
    target_ticket_id: ticketId, expected_version: version, target_order_id: orderId,
    target_finished_at: finishedAt + ":00-03:00", target_details: details,
    target_materials: materials, target_evidence: evidence,
  });
  if (error || !data) return { error: error?.message.includes("VERSION_CONFLICT")
    ? "O chamado foi atualizado. Reabra o formulário e confira a situação." : "Não foi possível concluir. Confira os dados, a situação da OS e os materiais já registrados." };
  revalidatePath("/portal/review");
  revalidatePath("/portal/tickets");
  revalidatePath(`/portal/tickets/${ticketId}`);
  return { redirectTo: `/portal/tickets/${ticketId}?message=Atendimento+registrado+e+enviado+para+validação.` };
}
