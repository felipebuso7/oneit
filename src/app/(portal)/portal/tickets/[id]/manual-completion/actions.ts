"use server";

import { revalidatePath } from "next/cache";
import sharp from "sharp";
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
  reason: z.string().trim().min(10).max(2000),
  signerRole: z.enum(["CUSTOMER","TECHNICIAN"]),
  signerName: z.string().trim().max(140).default(""),
  noCustomerReason: z.string().trim().max(500).default(""),
  signatureDataUrl: z.string().max(262144).startsWith("data:image/png;base64,"),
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
  try {
    const meta = await sharp(Buffer.from(await photo.arrayBuffer()),{limitInputPixels:50000000}).metadata();
    if ("image/"+meta.format !== photo.type) return null;
  } catch { return null; }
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
  if (details.signerRole === "CUSTOMER" ? details.signerName.length < 2 : details.noCustomerReason.length < 5)
    return {error:"Confira o nome do solicitante ou justifique a assinatura do técnico."};
  try {
    const image = sharp(Buffer.from(details.signatureDataUrl.split(",")[1],"base64"),{limitInputPixels:1000000});
    if ((await image.metadata()).format !== "png") throw new Error();
    const normalized = await image.flatten({background:"#fff"}).resize({width:700,height:300,fit:"inside",withoutEnlargement:true}).png().toBuffer();
    if ((await sharp(normalized).stats()).channels.every(channel=>channel.min>230)) throw new Error();
    details.signatureDataUrl = "data:image/png;base64," + normalized.toString("base64");
    if (details.signatureDataUrl.length > 262144) throw new Error();
  } catch {return {error:"Assinatura inválida ou em branco. Assine novamente ou envie uma imagem mais simples."};}
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("submit_manual_field_completion", {
    target_ticket_id: ticketId, expected_version: version, target_order_id: orderId,
    target_finished_at: finishedAt + ":00-03:00", target_details: details,
    target_materials: materials, target_evidence: evidence,
  });
  if (error || !data) {
    const messages:Record<string,string> = {
      MANUAL_INVALID_TIME:"Confira a hora de conclusão. Ela deve ser posterior à abertura, ao despacho e à chegada, sem estar no futuro.",
      MANUAL_VERSION_CONFLICT:"O chamado mudou durante o preenchimento. Confira a versão atual.",
      MANUAL_INVALID_ORDER:"A OS não pertence a este chamado.",
      MANUAL_INVALID_STATE:"A OS não permite conclusão ou já possui RTO.",
      MANUAL_NOT_AUTHORIZED:"Você não tem autorização para concluir esta OS.",
      MANUAL_INVALID_MATERIAL:"Confira a vigência e a quantidade dos materiais.",
      MANUAL_INVALID_EVIDENCE:"Uma foto não pôde ser validada. Selecione as fotos novamente.",
      MANUAL_INVALID_SIGNATURE:"Confira a assinatura e o nome informado.",
      MANUAL_TECHNICIAN_REQUIRED:"Confira o técnico atribuído e a justificativa.",
      PARTNER_SUBMISSION_ORGANIZATION_MISMATCH:"O banco recusou o vínculo da conclusão com a OS. Solicite a verificação da migração de fechamento manual.",
    };
    const reason = error?.message ?? "";
    console.error("manual-completion",{code:error?.code,reason: Object.hasOwn(messages,reason) ? reason : "RPC_FAILED"});
    return {error: Object.hasOwn(messages,reason) ? messages[reason] : "Gravação não confirmada. Confira a OS antes de repetir. Referência: "+(error?.code ?? "SEM_RECIBO")};
  }
  revalidatePath("/portal/review");
  revalidatePath("/portal/tickets");
  revalidatePath(`/portal/tickets/${ticketId}`);
  return { redirectTo: `/portal/tickets/${ticketId}?message=Atendimento+registrado+e+enviado+para+validação.` };
}
