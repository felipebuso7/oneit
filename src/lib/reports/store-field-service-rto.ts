import { createHash } from "node:crypto";

import { fieldServiceRtoSnapshotSchema, renderFieldServiceRtoPdf, type ReportEvidenceImage } from "@/domain/reports/pdf";
import { normalizeEvidenceImage } from "@/lib/reports/normalize-evidence-image";
import { createClient } from "@/lib/supabase/server";
import { createStorageAdmin } from "@/lib/supabase/storage-admin";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
export const CURRENT_RTO_TEMPLATE_VERSION = "RTO_TRAVEL_V3";

export function mergeApprovedTravelLocation(approved: Record<string, unknown> | null | undefined, event: Record<string, unknown> | null) {
  if (!approved && !event) return null;
  return { ...(approved ?? {}), ...(event ?? {}), ...(approved?.address && !event?.address ? { address: approved.address } : {}), ...(approved?.formattedAddress && !event?.formattedAddress ? { formattedAddress: approved.formattedAddress } : {}) };
}

/** Persist the PDF after the database has created an authorized RTO snapshot. */
export async function storeFieldServiceRtoPdf(supabase: SupabaseClient, reportId: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("RTO_STORAGE_UNAVAILABLE");

  const { data: report, error } = await supabase
    .from("field_service_rto_reports")
    .select("id, organization_id, service_order_id, ticket_id, snapshot, report_version, generated_by, storage_path, sha256")
    .eq("id", reportId)
    .single();
  const snapshot = report ? fieldServiceRtoSnapshotSchema.safeParse(report.snapshot) : null;
  if (error || !report || !snapshot?.success) throw new Error("RTO_SNAPSHOT_UNAVAILABLE");
  const { data: closure, error: closureError } = await supabase
    .from("field_service_ticket_closures")
    .select("id")
    .eq("report_id", report.id)
    .maybeSingle();
  if (closureError) throw new Error("RTO_CLOSURE_STATE_UNAVAILABLE");
  if (closure) {
    // Closed RTOs are frozen in the database. Always serve their saved file,
    // even if the current PDF template has changed; never regenerate history.
    if (!report.storage_path) throw new Error("RTO_CLOSED_FILE_UNAVAILABLE");
    const storage = createStorageAdmin("ticket-reports");
    const { data: signed } = await storage.createSignedUrl(report.storage_path, 300);
    if (!signed?.signedUrl) throw new Error("RTO_DOWNLOAD_UNAVAILABLE");
    return { reportId: report.id, downloadUrl: signed.signedUrl };
  }
  const hasApprovedTravelDistances = snapshot.data.distance_one_way_km != null
    && snapshot.data.estimated_return_km != null
    && snapshot.data.estimated_total_km != null;
  if (report.storage_path && snapshot.data.template_version === CURRENT_RTO_TEMPLATE_VERSION && hasApprovedTravelDistances) {
    const storage = createStorageAdmin("ticket-reports");
    const { data: signed } = await storage.createSignedUrl(report.storage_path, 300);
    if (signed?.signedUrl) return { reportId: report.id, downloadUrl: signed.signedUrl };
    const { error: resetError } = await supabase.rpc("prepare_field_service_rto_regeneration", { target_report_id: report.id });
    if (resetError) throw new Error("RTO_REGENERATION_UNAVAILABLE");
  }
  const { data: reviewer, error: reviewerError } = await supabase.from("user_profiles").select("full_name").eq("id", report.generated_by).maybeSingle();
  if (reviewerError || !reviewer?.full_name?.trim()) throw new Error("RTO_REVIEWER_UNAVAILABLE");
  const { data: approvedTravel } = await supabase
    .from("service_order_travel_reviews")
    .select("origin_address,destination_address,travel_started_at,checked_in_at,one_way_km,return_km,total_km,route_status,route_source")
    .eq("service_order_id", report.service_order_id)
    .maybeSingle();
  const { data: ticketContext } = await supabase.from("tickets").select("requester_collaborator_id, department_unit_id").eq("id", report.ticket_id).maybeSingle();
  const [{ data: requester }, { data: department }] = await Promise.all([
    ticketContext?.requester_collaborator_id
      ? supabase.from("collaborators").select("full_name").eq("id", ticketContext.requester_collaborator_id).maybeSingle()
      : Promise.resolve({ data: null }),
    ticketContext?.department_unit_id
      ? supabase.from("organization_units").select("name").eq("id", ticketContext.department_unit_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const { data: locationEvents } = await supabase.from("service_order_location_events").select("event_type,latitude,longitude,accuracy_m,captured_at,address_data,address_status").eq("service_order_id", report.service_order_id).eq("capture_status", "CAPTURED");
  const eventLocation = (eventType: string) => {
    const event = (locationEvents ?? []).filter((item) => item.event_type === eventType).at(-1);
    if (!event) return null;
    const address = event.address_data && typeof event.address_data === "object" ? event.address_data as Record<string, unknown> : {};
    return { latitude: event.latitude, longitude: event.longitude, accuracy: event.accuracy_m, capturedAt: event.captured_at, address: address.address ?? address.formattedAddress ?? address.display_name ?? null, formattedAddress: address.formattedAddress ?? address.display_name ?? address.address ?? null, addressStatus: event.address_status ?? null };
  };
  // Approved manual travel data is authoritative. Event enrichment may add
  // coordinates/timestamps, but must never replace a validated address with a
  // location event that has no reverse-geocoded address.
  if (report.storage_path && snapshot.data.template_version !== CURRENT_RTO_TEMPLATE_VERSION) {
    const { error: resetError } = await supabase.rpc("prepare_field_service_rto_regeneration", { target_report_id: report.id });
    if (resetError) throw new Error("RTO_REGENERATION_UNAVAILABLE");
  }
  const reportSnapshot = {
    ...snapshot.data,
    template_version: CURRENT_RTO_TEMPLATE_VERSION,
    reviewer_name: reviewer.full_name.trim(),
    requester_name: requester?.full_name?.trim() ?? null,
    department_name: department?.name?.trim() ?? null,
    travel_started_at: approvedTravel?.travel_started_at ?? snapshot.data.travel_started_at,
    checked_in_at: approvedTravel?.checked_in_at ?? snapshot.data.checked_in_at,
    distance_one_way_km: approvedTravel?.one_way_km ?? snapshot.data.distance_one_way_km,
    estimated_return_km: approvedTravel?.return_km ?? snapshot.data.estimated_return_km,
    estimated_total_km: approvedTravel?.total_km ?? snapshot.data.estimated_total_km,
    travel_location: mergeApprovedTravelLocation(approvedTravel?.origin_address ? { address: approvedTravel.origin_address } : snapshot.data.travel_location, eventLocation("TRAVEL_STARTED")),
    check_in_location: mergeApprovedTravelLocation(approvedTravel?.destination_address ? { address: approvedTravel.destination_address } : snapshot.data.check_in_location, eventLocation("CHECK_IN")),
    check_out_location: mergeApprovedTravelLocation(snapshot.data.check_out_location, eventLocation("CHECK_OUT")),
  };

  const evidenceStorage = createStorageAdmin("ticket-evidences");
  const evidenceImages: ReportEvidenceImage[] = [];
  for (const evidence of snapshot.data.evidence.slice(0, 8)) {
    if (!evidence || typeof evidence !== "object") continue;
    const item = evidence as { storagePath?: unknown; mime?: unknown };
    if (typeof item.storagePath !== "string" || typeof item.mime !== "string") continue;
    const partnerPath = new RegExp(`^partner/${report.service_order_id}/[0-9a-f-]+\\.(jpg|png|webp)$`, "i");
    const internalPath = new RegExp(`^${report.organization_id}/${report.ticket_id}/[0-9a-f-]+\\.(jpg|png|webp)$`, "i");
    if (!partnerPath.test(item.storagePath) && !internalPath.test(item.storagePath)) continue;
    const { data: file } = await evidenceStorage.download(item.storagePath);
    if (!file || file.size > 4 * 1024 * 1024) continue;
    try {
      evidenceImages.push(await normalizeEvidenceImage(new Uint8Array(await file.arrayBuffer()), item.mime));
    } catch {
      // Uma evidência corrompida não impede a emissão das demais fotos.
    }
  }
  const pdf = await renderFieldServiceRtoPdf(reportSnapshot, evidenceImages);
  if (!(pdf instanceof Uint8Array) || pdf.byteLength < 4 || String.fromCharCode(...pdf.slice(0, 4)) !== "%PDF") throw new Error("RTO_UPLOAD_FAILED");
  const hash = createHash("sha256").update(pdf).digest("hex");
  let path = `${report.organization_id}/field-service/${report.service_order_id}/rto-v${report.report_version}.pdf`;
  const storage = createStorageAdmin("ticket-reports");
  let { error: uploadError } = await storage.upload(path, pdf, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    // Uma tentativa anterior pode ter enviado o PDF antes de falhar o registro.
    // Reutilize somente se o conteúdo armazenado for exatamente o mesmo.
    const { data: existing } = await storage.download(path);
    const existingHash = existing ? createHash("sha256").update(new Uint8Array(await existing.arrayBuffer())).digest("hex") : null;
    if (existingHash === hash) {
      uploadError = null;
    } else {
      // A historical object may occupy the same version path. Never overwrite
      // it; use a content-addressed suffix for this new immutable document.
      path = `${report.organization_id}/field-service/${report.service_order_id}/rto-v${report.report_version}-${hash.slice(0, 12)}.pdf`;
      ({ error: uploadError } = await storage.upload(path, pdf, { contentType: "application/pdf", upsert: false }));
    }
    if (uploadError) throw new Error("RTO_UPLOAD_FAILED");
  }

  const { error: registrationError } = await supabase.rpc("register_field_service_rto_file", {
    target_report_id: report.id,
    target_storage_path: path,
    target_sha256: hash,
  });
  if (registrationError) {
    if (registrationError.message?.includes("RTO_FILE_ALREADY_REGISTERED")) throw new Error("RTO_FILE_ALREADY_REGISTERED");
    throw new Error("RTO_REGISTER_FAILED");
  }

  const { data: signed } = await storage.createSignedUrl(path, 300);
  if (!signed?.signedUrl) throw new Error("RTO_DOWNLOAD_UNAVAILABLE");
  return { reportId: report.id, downloadUrl: signed.signedUrl };
}
