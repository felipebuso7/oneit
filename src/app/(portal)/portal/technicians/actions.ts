"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/current-user";
import { technicianSchema } from "@/lib/validation/organization";
import { createAuthAdmin } from "@/lib/supabase/auth-admin";
import { linkTechnicianIdentity, resolveOrInviteTechnicianIdentity } from "@/lib/technicians/provision-access";
import { z } from "zod";

const technicianStatusSchema = z.object({
  technicianId: z.uuid(),
  organizationId: z.uuid(),
  status: z.enum(["AVAILABLE", "UNAVAILABLE", "BUSY", "OFFLINE", "VACATION"]),
});

export async function createTechnician(formData: FormData) {
  const parsed = technicianSchema.safeParse({
    organizationId: formData.get("organizationId"), fullName: formData.get("fullName"),
    email: formData.get("email") || undefined, phone: formData.get("phone") || undefined,
    employmentType: formData.get("employmentType"), baseCity: formData.get("baseCity") || undefined,
    primaryRegionId: formData.get("primaryRegionId") || undefined,
  });
  if (!parsed.success) redirect("/portal/technicians?message=Dados+do+técnico+inválidos.");

  const { supabase, user } = await requireUser();
  const isPartner = /parceir|extern/i.test(parsed.data.employmentType);
  if (!isPartner && !parsed.data.email) redirect("/portal/technicians?message=Informe+um+e-mail+para+enviar+o+acesso+do+portal+ao+técnico+fixo.");
  const { data: authorization } = await supabase.from("user_roles").select("id").eq("user_id", user.id)
    .eq("organization_id", parsed.data.organizationId).in("role", ["SUPER_ADMIN", "ORG_ADMIN"]).maybeSingle();
  if (!authorization) redirect("/portal/technicians?message=Você+não+tem+permissão+para+cadastrar+técnicos+nesta+organização.");
  let authAdmin: ReturnType<typeof createAuthAdmin> | undefined;
  if (!isPartner) {
    try { authAdmin = createAuthAdmin(); }
    catch { redirect("/portal/technicians?message=O+envio+de+acessos+não+está+configurado.+Nenhum+técnico+foi+cadastrado."); }
  }
  const { data: technician, error } = await supabase.from("technicians").insert({
    organization_id: parsed.data.organizationId, full_name: parsed.data.fullName, email: parsed.data.email,
    phone: parsed.data.phone, employment_type: parsed.data.employmentType, base_city: parsed.data.baseCity,
    primary_region_id: parsed.data.primaryRegionId,
    // A technician created by an administrator is ready for dispatch by default.
    // Explicit unavailability remains available through the status action.
    status: "AVAILABLE",
  }).select("id,full_name,email,phone,employment_type,organization_id").single();
  if (error) redirect("/portal/technicians?message=Não+foi+possível+criar+o+técnico.");
  // A trigger no banco cria o cadastro mestre automaticamente. O update abaixo
  // também torna a operação compatível com ambientes anteriores à trigger e
  // mantém os dados administrativos como fonte de verdade.
  const fieldEmail = (technician.email ?? `tecnico-${technician.id.slice(0, 8)}@oneit.local`).toLowerCase();
  const fieldType = isPartner ? "partner" : "internal";
  const fieldPayload = { name: technician.full_name, email: fieldEmail, technician_type: fieldType, phone: technician.phone ?? null, active: true };
  const { data: existingField, error: fieldLookupError } = await supabase.from("field_service_technicians")
    .select("id").eq("organization_id", technician.organization_id).eq("operational_technician_id", technician.id).maybeSingle();
  if (fieldLookupError) redirect("/portal/technicians?message=Técnico criado, mas não foi possível confirmar o vínculo automático com o Field Service.");
  if (existingField) {
    const { data: fieldUpdated, error: fieldUpdateError } = await supabase.from("field_service_technicians").update(fieldPayload).eq("id", existingField.id).select("id").maybeSingle();
    if (fieldUpdateError || !fieldUpdated) redirect("/portal/technicians?message=Técnico criado, mas não foi possível atualizar o vínculo do Field Service.");
  } else {
    const { error: fieldInsertError } = await supabase.from("field_service_technicians").insert({
      organization_id: technician.organization_id, ...fieldPayload, operational_technician_id: technician.id,
    });
    if (fieldInsertError && fieldInsertError.code !== "23505") redirect("/portal/technicians?message=Técnico criado, mas não foi possível criar o vínculo automático com o Field Service.");
  }
  if (!isPartner && authAdmin) {
    try {
      const identity = await resolveOrInviteTechnicianIdentity(authAdmin, technician.email!);
      await linkTechnicianIdentity(authAdmin, { technicianId: technician.id, authUserId: identity.userId, actorId: user.id });
    } catch (provisionError) {
      const code = provisionError instanceof Error ? provisionError.message : "TECHNICIAN_ACCESS_PROVISION_FAILED";
      console.error("[technician-access] automatic provisioning incomplete", { technicianId: technician.id, code });
      revalidatePath("/portal/technicians");
      redirect(`/portal/technicians?message=${encodeURIComponent("Técnico cadastrado, mas o acesso ao portal não foi vinculado. Use ‘Enviar acesso ao portal’ para concluir.")}`);
    }
  }
  revalidatePath("/portal/technicians"); redirect("/portal/technicians?message=Técnico+cadastrado.");
}

export async function sendTechnicianPortalAccess(formData: FormData) {
  const parsed = z.object({ technicianId: z.uuid(), organizationId: z.uuid() }).safeParse({
    technicianId: formData.get("technicianId"), organizationId: formData.get("organizationId"),
  });
  if (!parsed.success) redirect("/portal/technicians?message=Dados+do+acesso+do+técnico+inválidos.");
  const { supabase, user } = await requireUser();
  const { data: authorization } = await supabase.from("user_roles").select("id").eq("user_id", user.id)
    .eq("organization_id", parsed.data.organizationId).in("role", ["SUPER_ADMIN", "ORG_ADMIN"]).maybeSingle();
  if (!authorization) redirect("/portal/technicians?message=Você+não+tem+permissão+para+gerenciar+acessos+nesta+organização.");

  const { data: technician, error } = await supabase.from("technicians")
    .select("id,organization_id,user_id,full_name,email,employment_type,active")
    .eq("id", parsed.data.technicianId).eq("organization_id", parsed.data.organizationId).maybeSingle();
  if (error || !technician) redirect("/portal/technicians?message=Técnico+não+encontrado+nesta+organização.");
  if (!technician.active) redirect("/portal/technicians?message=Técnico+inativo+não+pode+receber+acesso.");
  if (/parceir|extern/i.test(technician.employment_type)) redirect("/portal/technicians?message=O+convite+automático+é+somente+para+técnicos+fixos.");
  if (technician.user_id) redirect("/portal/technicians?message=Este+técnico+já+tem+uma+conta+vinculada.");
  if (!technician.email?.trim()) redirect("/portal/technicians?message=Cadastre+o+e-mail+do+técnico+antes+de+enviar+o+acesso.");

  let authAdmin: ReturnType<typeof createAuthAdmin>;
  try { authAdmin = createAuthAdmin(); }
  catch { redirect("/portal/technicians?message=O+serviço+de+convites+não+está+configurado+no+servidor."); }
  let identity: { userId: string; invitationSent: boolean } | undefined;
  let provisioningCode: string | undefined;
  try {
    identity = await resolveOrInviteTechnicianIdentity(authAdmin, technician.email);
    await linkTechnicianIdentity(authAdmin, { technicianId: technician.id, authUserId: identity.userId, actorId: user.id });
  } catch (provisionError) {
    provisioningCode = provisionError instanceof Error ? provisionError.message : "TECHNICIAN_ACCESS_PROVISION_FAILED";
    console.error("[technician-access] manual provisioning incomplete", { technicianId: technician.id, code: provisioningCode });
  }
  if (provisioningCode) {
    if (provisioningCode === "TECHNICIAN_AUTH_EMAIL_UNCONFIRMED") {
      redirect("/portal/technicians?message=Há+uma+conta+pendente+de+confirmação+para+esse+e-mail.+Conclua+a+confirmação+antes+de+vincular.");
    }
    if (provisioningCode === "TECHNICIAN_AUTH_ROLE_CONFLICT") {
      redirect("/portal/technicians?message=Esse+e-mail+já+possui+outro+perfil+de+acesso.+O+vínculo+foi+bloqueado+por+segurança.");
    }
    redirect("/portal/technicians?message=Não+foi+possível+confirmar+o+acesso.+Consulte+o+registro+de+auditoria+técnica+e+tente+novamente.");
  }
  revalidatePath("/portal/technicians");
  revalidatePath("/portal/field");
  const message = identity?.invitationSent
    ? `Convite de acesso enviado para ${technician.email}. O técnico definirá a própria senha pelo link.`
    : `Conta existente vinculada ao portal para ${technician.full_name}.`;
  redirect(`/portal/technicians?message=${encodeURIComponent(message)}`);
}

export async function updateTechnician(formData: FormData) {
  const parsed = technicianSchema.extend({ technicianId: z.uuid() }).safeParse({
    technicianId: formData.get("technicianId"), organizationId: formData.get("organizationId"), fullName: formData.get("fullName"),
    email: formData.get("email") || undefined, phone: formData.get("phone") || undefined,
    employmentType: formData.get("employmentType"), baseCity: formData.get("baseCity") || undefined,
    primaryRegionId: formData.get("primaryRegionId") || undefined,
  });
  if (!parsed.success) redirect("/portal/technicians?message=Dados do técnico inválidos.");
  const { supabase } = await requireUser();
  const { data: currentTechnician, error: currentTechnicianError } = await supabase.from("technicians")
    .select("user_id,email").eq("id", parsed.data.technicianId).eq("organization_id", parsed.data.organizationId).maybeSingle();
  if (currentTechnicianError || !currentTechnician) redirect("/portal/technicians?message=Técnico+não+encontrado+nesta+organização.");
  if (currentTechnician.user_id && (currentTechnician.email ?? "").trim().toLowerCase() !== (parsed.data.email ?? "").trim().toLowerCase()) {
    redirect("/portal/technicians?message=O+e-mail+de+um+técnico+com+acesso+vinculado+precisa+ser+alterado+no+fluxo+de+gestão+de+identidade.");
  }
  const { data: technician, error } = await supabase.from("technicians").update({
    full_name: parsed.data.fullName, email: parsed.data.email ?? null, phone: parsed.data.phone ?? null,
    employment_type: parsed.data.employmentType, base_city: parsed.data.baseCity ?? null, primary_region_id: parsed.data.primaryRegionId ?? null,
  }).eq("id", parsed.data.technicianId).eq("organization_id", parsed.data.organizationId)
    .select("id,full_name,email,phone,employment_type,organization_id,active,user_id").single();
  if (error || !technician) redirect("/portal/technicians?message=Não foi possível atualizar o técnico.");
  const fieldEmail = (technician.email ?? `tecnico-${technician.id.slice(0, 8)}@oneit.local`).toLowerCase();
  const fieldType = /parceir|extern/i.test(technician.employment_type) ? "partner" : "internal";
  const { data: fieldUpdated, error: fieldError } = await supabase.from("field_service_technicians").update({
    name: technician.full_name, email: fieldEmail, phone: technician.phone ?? null, technician_type: fieldType, active: technician.active,
  }).eq("organization_id", technician.organization_id).eq("operational_technician_id", technician.id).select("id").maybeSingle();
  if (fieldError || !fieldUpdated) redirect("/portal/technicians?message=Técnico atualizado, mas o vínculo do Field Service não foi atualizado.");
  revalidatePath("/portal/technicians"); revalidatePath("/portal/field-service");
  redirect("/portal/technicians?message=Técnico+atualizado.");
}

export async function syncFieldServiceTechnicians(formData: FormData) {
  const organizationId = String(formData.get("organizationId") ?? "");
  if (!z.uuid().safeParse(organizationId).success) redirect("/portal/technicians?message=Organização inválida.");
  const { supabase } = await requireUser();
  const [{ data: operational, error: operationalError }, { data: masters, error: masterError }] = await Promise.all([
    supabase.from("technicians").select("id,organization_id,full_name,email,phone,employment_type,active").eq("organization_id", organizationId).eq("active", true),
    supabase.from("field_service_technicians").select("id,email,operational_technician_id").eq("organization_id", organizationId),
  ]);
  if (operationalError || masterError) redirect("/portal/technicians?message=Não foi possível ler os cadastros para sincronização.");
  const byEmail = new Map((masters ?? []).map((master) => [master.email.toLowerCase(), master]));
  const linkedIds = new Set((masters ?? []).map((master) => master.operational_technician_id).filter(Boolean));
  let created = 0;
  let linked = 0;
  for (const technician of operational ?? []) {
    if (linkedIds.has(technician.id)) continue;
    const email = (technician.email ?? `tecnico-${technician.id.slice(0, 8)}@oneit.local`).toLowerCase();
    const existing = byEmail.get(email);
    if (existing) {
      const { data: linkedRecord, error } = await supabase.from("field_service_technicians").update({ operational_technician_id: existing.operational_technician_id ?? technician.id, name: technician.full_name, email, phone: technician.phone ?? null, active: technician.active }).eq("id", existing.id).is("operational_technician_id", null).select("id").maybeSingle();
      if (!error && linkedRecord) linked += 1;
      continue;
    }
    const { error } = await supabase.from("field_service_technicians").insert({
      organization_id: technician.organization_id, name: technician.full_name, email,
      technician_type: /parceir|extern/i.test(technician.employment_type) ? "partner" : "internal",
      phone: technician.phone, operational_technician_id: technician.id,
    });
    if (!error) created += 1;
  }
  revalidatePath("/portal/technicians");
  revalidatePath("/portal/field-service");
  redirect(`/portal/technicians?message=${encodeURIComponent(`Sincronização concluída: ${created} cadastro(s) criado(s) e ${linked} vínculo(s) recuperado(s).`)}`);
}

export async function linkFieldServiceTechnician(formData: FormData) {
  const parsed = z.object({
    fieldServiceTechnicianId: z.uuid(),
    operationalTechnicianId: z.uuid(),
  }).safeParse({
    fieldServiceTechnicianId: formData.get("fieldServiceTechnicianId"),
    operationalTechnicianId: formData.get("operationalTechnicianId"),
  });
  if (!parsed.success) redirect("/portal/technicians?message=Vínculo+de+técnico+inválido.");

  const { supabase } = await requireUser();
  const { data: master, error: masterError } = await supabase.from("field_service_technicians")
    .select("id,organization_id").eq("id", parsed.data.fieldServiceTechnicianId).maybeSingle();
  if (masterError || !master) redirect("/portal/technicians?message=Cadastro+de+Field+Service+não+encontrado.");

  const { data: operational, error: operationalError } = await supabase.from("technicians")
    .select("id").eq("id", parsed.data.operationalTechnicianId).eq("organization_id", master.organization_id).maybeSingle();
  if (operationalError || !operational) redirect("/portal/technicians?message=O+técnico+operacional+deve+pertencer+à+mesma+organização.");

  const { data: linkedRecord, error } = await supabase.from("field_service_technicians")
    .update({ operational_technician_id: operational.id })
    .eq("id", master.id).eq("organization_id", master.organization_id).select("id").maybeSingle();
  if (error || !linkedRecord) redirect(error?.code === "23505" ? "/portal/technicians?message=Esse+técnico+operacional+já+está+vinculado+a+outro+cadastro." : "/portal/technicians?message=Não+foi+possível+salvar+o+vínculo.");

  revalidatePath("/portal/technicians");
  revalidatePath("/portal/field-service");
  revalidatePath("/portal/scheduling");
  redirect("/portal/technicians?message=Técnico+vinculado+ao+Field+Service.");
}

export async function updateTechnicianStatus(formData: FormData) {
  const parsed = technicianStatusSchema.safeParse({
    technicianId: formData.get("technicianId"),
    organizationId: formData.get("organizationId"),
    status: formData.get("status"),
  });
  if (!parsed.success) redirect("/portal/technicians?message=Status+de+técnico+inválido.");

  const { supabase } = await requireUser();
  const { data: updated, error } = await supabase.from("technicians")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.technicianId)
    .eq("organization_id", parsed.data.organizationId)
    .eq("active", true)
    .select("id,status,organization_id,full_name,email,phone,employment_type")
    .maybeSingle();
  if (error || !updated) redirect(`/portal/technicians?message=${encodeURIComponent(error ? "Não foi possível alterar a disponibilidade do técnico." : "Técnico não encontrado, inativo ou sem permissão para alteração.")}`);

  // O cadastro operacional e o vínculo usado pelo despacho precisam permanecer
  // coerentes. Um vínculo que foi desativado não pode continuar bloqueando o
  // técnico depois que o gestor o habilita novamente.
  if (parsed.data.status === "AVAILABLE") {
    const { data: mapping, error: mappingError } = await supabase.from("field_service_technicians")
      .update({ active: true })
      .eq("organization_id", parsed.data.organizationId)
      .eq("operational_technician_id", parsed.data.technicianId)
      .select("id");
    if (mappingError) redirect("/portal/technicians?message=Disponibilidade atualizada, mas não foi possível reativar o vínculo do Field Service.");

    // Cadastros antigos podem ter o técnico operacional sem o registro mestre.
    // Reativar o técnico deve reparar esse vínculo automaticamente, sem exigir
    // que o gestor execute uma sincronização manual antes do despacho.
    if (!mapping?.length) {
      const fallbackEmail = (updated.email ?? `tecnico-${updated.id.slice(0, 8)}@oneit.local`).toLowerCase();
      const technicianType = /parceir|extern/i.test(updated.employment_type) ? "partner" : "internal";
      const { error: mappingInsertError } = await supabase.from("field_service_technicians").insert({
        organization_id: updated.organization_id,
        name: updated.full_name,
        email: fallbackEmail,
        technician_type: technicianType,
        phone: updated.phone ?? null,
        operational_technician_id: updated.id,
        active: true,
      });
      if (mappingInsertError && mappingInsertError.code !== "23505") redirect("/portal/technicians?message=Disponibilidade atualizada, mas não foi possível criar o vínculo automático do Field Service.");
    }
  }

  revalidatePath("/portal/technicians");
  revalidatePath("/portal/field-service");
  redirect(`/portal/technicians?message=${parsed.data.status === "AVAILABLE" ? "Técnico+habilitado+para+despacho." : "Disponibilidade+do+técnico+atualizada."}`);
}
