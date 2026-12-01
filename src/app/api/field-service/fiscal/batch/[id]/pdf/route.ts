import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";
import { validateBillingLineReadiness } from "@/lib/field-service/billing-readiness";
import { billingTotalsMatch } from "@/lib/field-service/billing-total";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!z.string().uuid().safeParse(id).success) return Response.json({ code: "INVALID_BATCH_ID" }, { status: 400 });
  const supabase = await createClient(); const { data: auth, error: authError } = await supabase.auth.getUser(); if (authError || !auth.user) return Response.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  const { data: batch, error: batchError } = await supabase.from("fiscal_batches").select("id,organization_id,batch_number,competence,total_amount,measurement_sheet_ids,status").eq("id", id).maybeSingle(); if (batchError) return Response.json({ code: "FISCAL_BATCH_UNAVAILABLE" }, { status: 503 }); if (!batch) return Response.json({ code: "FISCAL_BATCH_NOT_FOUND" }, { status: 404 });
  const { data: role, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id).eq("organization_id", batch.organization_id).in("role", ["SUPER_ADMIN", "ORG_ADMIN", "MANAGER", "FINANCE"]).limit(1).maybeSingle();
  if (roleError) return Response.json({ code: "FISCAL_BATCH_AUTHORIZATION_UNAVAILABLE" }, { status: 503 });
  if (!role) return Response.json({ code: "FISCAL_BATCH_NOT_AUTHORIZED" }, { status: 403 });
  const { data: lines, error } = await supabase.from("measurement_sheet_lines").select("ticket_number,lpu_code,description,quantity,unit_price,total_price,line_kind,source_reference").in("measurement_sheet_id", batch.measurement_sheet_ids ?? []).order("ticket_number"); if (error) return Response.json({ code: "MEASUREMENT_LINES_UNAVAILABLE" }, { status: 503 });
  const incomplete = (lines ?? []).map((line) => ({ ticket: line.ticket_number, missing: validateBillingLineReadiness(line).missing })).filter((line) => line.missing.length);
  if (incomplete.length) return Response.json({ code: "BILLING_DOCUMENT_INCOMPLETE", incomplete }, { status: 422 });
  if (!billingTotalsMatch(Number(batch.total_amount), (lines ?? []).map((line) => Number(line.total_price)))) return Response.json({ code: "BILLING_TOTAL_MISMATCH" }, { status: 422 });
  const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica); const bold = await pdf.embedFont(StandardFonts.HelveticaBold); const navy = rgb(0.035, 0.184, 0.251); const [oneitLogo, serviciaLogo] = await Promise.all([readBrandLogo(pdf, "sabesp-logo-rto.png"), readBrandLogo(pdf, "servicia-logo-rto.png")]);
  const orderCount = new Set((lines ?? []).map((line) => line.ticket_number)).size; const cover = pdf.addPage([842, 595]); cover.drawRectangle({ x: 0, y: 555, width: 842, height: 40, color: navy }); if (oneitLogo) cover.drawImage(oneitLogo, { x: 32, y: 564, width: 70, height: 22 }); if (serviciaLogo) cover.drawImage(serviciaLogo, { x: 718, y: 564, width: 92, height: 22 }); cover.drawText("LOTE FISCAL", { x: 390, y: 570, size: 11, font: bold, color: rgb(1, 1, 1) }); cover.drawText(`Competência ${batch.competence}`, { x: 650, y: 530, size: 10, font }); cover.drawText(`Lote ${batch.batch_number}`, { x: 32, y: 520, size: 13, font: bold, color: navy }); cover.drawText(`Status: ${batch.status}`, { x: 32, y: 495, size: 10, font }); cover.drawText(`OS consolidadas: ${orderCount}`, { x: 32, y: 475, size: 10, font }); cover.drawText(`Total: R$ ${Number(batch.total_amount ?? 0).toFixed(2)}`, { x: 32, y: 450, size: 14, font: bold, color: rgb(0.78, 0.25, 0.02) }); cover.drawText("Documento gerado a partir dos dados persistidos do lote fiscal.", { x: 32, y: 400, size: 10, font, color: rgb(0.35, 0.4, 0.43) }); cover.drawText("ONEIT · uso interno", { x: 32, y: 24, size: 8, font, color: rgb(0.35, 0.4, 0.43) });
  let page = pdf.addPage([842, 595]); let y = 560; page.drawText("Detalhamento micro", { x: 32, y, size: 14, font: bold, color: navy }); y -= 24; page.drawText("OS", { x: 32, y, size: 9, font: bold, color: navy }); page.drawText("LPU", { x: 125, y, size: 9, font: bold, color: navy }); page.drawText("Descrição", { x: 220, y, size: 9, font: bold, color: navy }); page.drawText("Qtd.", { x: 650, y, size: 9, font: bold, color: navy }); page.drawText("Total", { x: 730, y, size: 9, font: bold, color: navy }); y -= 18;
  for (const line of lines ?? []) { if (y < 40) { page = pdf.addPage([842, 595]); y = 560; page.drawText("Detalhamento micro (continuação)", { x: 32, y, size: 14, font: bold, color: navy }); y -= 28; } page.drawText(line.ticket_number.slice(0, 14), { x: 32, y, size: 8, font }); page.drawText((line.lpu_code ?? (line.line_kind === "EXTRA" ? "EXTRA" : "-")).slice(0, 12), { x: 125, y, size: 8, font }); page.drawText(line.description.slice(0, 62), { x: 220, y, size: 8, font }); page.drawText(String(line.quantity), { x: 650, y, size: 8, font }); page.drawText(`R$ ${Number(line.total_price).toFixed(2)}`, { x: 730, y, size: 8, font }); y -= 16; }
  const bytes = await pdf.save(); return new Response(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${batch.batch_number}.pdf"`, "Cache-Control": "private, no-store" } });
}

async function readBrandLogo(document: PDFDocument, filename: string) {
  try { return await document.embedPng(await readFile(path.join(process.cwd(), "public", filename))); } catch { return null; }
}
