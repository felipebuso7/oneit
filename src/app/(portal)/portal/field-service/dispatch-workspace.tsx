"use client";

import Link from "next/link";
import { fieldStage, isInField } from "@/domain/dashboard/field-stage";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { isShareableAccessLink, whatsappRecipient } from "@/lib/field-service/dispatch-sharing";
import { buildWhatsAppMessage, buildWhatsAppUrl } from "@/lib/field-service/whatsapp-message";
import { ScheduledOrderManagement } from "@/components/field-service/scheduled-order-management";

type Ticket = { id: string; organization_id: string; customer_id: string; location_id: string; ticket_number: string; title: string; priority: number; operational_status: string; opened_at: string; requester_contact_name?: string | null; requester_contact_phone?: string | null };
type Order = { id: string; organization_id: string; ticket_id: string; order_number: string; status: string; technician_id: string | null; scheduled_at: string | null; partner_whatsapp?: string | null; partner_order_number?: string | null };
type Technician = { id: string; organization_id: string; full_name: string; phone?: string | null; mobile?: string | null; status: string; base_city: string | null; active: boolean; is_partner?: boolean };
type Location = { id: string; organization_id: string; customer_id: string; name: string; street: string | null; street_number: string | null; complement?: string | null; district?: string | null; postal_code?: string | null; city: string; state_code: string | null; active: boolean };
type LocationContact = { id: string; location_id: string; name: string; phone: string | null; mobile: string | null; active: boolean };

type Review = { id: string; organization_id: string; service_order_id: string; status: string };
type Props = { tickets: Ticket[]; orders: Order[]; technicians: Technician[]; locations: Location[]; locationContacts: LocationContact[]; pendingReviews: Review[]; unlinkedTechnicians: number; unavailableTechnicians: number; initialTicketId?: string };
type DispatchSummary = { ticket: Ticket; technician: Technician; location: Location | undefined; contact: LocationContact | undefined; date: string; shift: string; accessUrl: string | null; accessCode: string | null };
type DispatchState = "idle" | "validating" | "persisting" | "persisted" | "preparing_message" | "copying" | "copied" | "opening_whatsapp" | "popup_blocked" | "failed";

const dispatchable = new Set(["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED"]);
const activeStatuses = new Set(["DISPATCHED", "TRAVELING", "CHECKED_IN", "IN_SERVICE"]);
const statusLabel: Record<string, string> = { DISPATCHED: "Agendada", TRAVELING: "Em deslocamento", CHECKED_IN: "No local", IN_SERVICE: "Em atendimento", COMPLETED: "Aguardando validação", VALIDATED: "Validada" };
const ticketStatusLabel: Record<string, string> = { NEW: "Aberto", TRIAGE: "Em triagem", AWAITING_SCHEDULING: "Aguardando despacho", SCHEDULED: "Agendado", ASSIGNED: "Atribuído" };
const technicianStatusLabel: Record<string, string> = { AVAILABLE: "Disponível", UNAVAILABLE: "Indisponível", BUSY: "Em atendimento", ON_LEAVE: "Em afastamento" };
const pendingTicketStatuses = new Set(["NEW", "TRIAGE", "AWAITING_SCHEDULING"]);
const shiftWindows: Record<string, { label: string; start: number; end: number }> = { MORNING: { label: "Manhã · 08:00–12:00", start: 8, end: 12 }, AFTERNOON: { label: "Tarde · 13:00–18:00", start: 13, end: 18 }, NIGHT: { label: "Noite · 19:00–22:00", start: 19, end: 22 } };
const dispatchErrors: Record<string, string> = {
  SCHEDULE_CONFLICT: "O técnico já possui atendimento nesse horário. Escolha outra janela.",
  DISPATCH_STATE_CONFLICT: "O chamado mudou ou já possui OS. Atualize a fila.",
  DISPATCH_NOT_AUTHORIZED: "Seu perfil não pode despachar este chamado.",
  DISPATCH_REFERENCE_INVALID: "Confira técnico, polo e horários selecionados.",
  DISPATCH_MAPPING_UNAVAILABLE: "A configuração do técnico ainda não está disponível no ambiente. O despacho não foi confirmado.",
  DISPATCH_DATABASE_ERROR: "O banco recusou o despacho. Nenhuma nova OS foi confirmada; tente novamente após atualizar a fila.",
  DISPATCH_PHONE_REQUIRED: "Informe um telefone WhatsApp válido para este técnico antes de salvar o despacho manual.",
  DISPATCH_METADATA_UNAVAILABLE: "O despacho foi interrompido porque os metadados de entrega não puderam ser confirmados. Atualize a fila antes de tentar novamente.",
  PARTNER_ACCESS_DATABASE_ERROR: "O despacho foi salvo, mas o acesso seguro do técnico não foi gerado. Não copie uma mensagem incompleta; atualize a fila e tente novamente.",
  PARTNER_WHATSAPP_REQUIRED: "Informe o WhatsApp do técnico parceiro para encaminhar este atendimento.",
  PARTNER_ACCESS_NOT_AUTHORIZED: "O despacho foi salvo, mas seu perfil não pode gerar o acesso seguro desta OS.",
  PARTNER_ACCESS_INVALID_ORDER_STATE: "O despacho foi salvo, mas a OS não está em um estado compatível para gerar o acesso.",
  AUTH_REQUIRED: "Sua sessão expirou. Entre novamente para concluir o despacho.",
  ORIGIN_REJECTED: "A requisição foi rejeitada pelo domínio atual. Recarregue a página e tente novamente.",
  INVALID_DISPATCH: "Confira os dados da visita e tente novamente.",
};

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

function isWhatsAppConversationUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && ["wa.me", "api.whatsapp.com", "web.whatsapp.com"].includes(parsed.hostname.toLowerCase())
      && Boolean(parsed.searchParams.get("text"));
  } catch {
    return false;
  }
}

function dispatchStateLabel(state: DispatchState) {
  switch (state) {
    case "validating": return "Validando dados…";
    case "persisting": return "Salvando despacho e agendamento…";
    case "persisted": return "Despacho salvo";
    case "preparing_message": return "Gerando mensagem…";
    case "copying": return "Copiando mensagem…";
    case "copied": return "Mensagem copiada";
    case "opening_whatsapp": return "Abrindo WhatsApp…";
    case "popup_blocked": return "WhatsApp bloqueado — use o link abaixo";
    case "failed": return "Falha — tente novamente";
    default: return "";
  }
}

export function DispatchWorkspace({ tickets, orders, technicians, locations, locationContacts, pendingReviews, unlinkedTechnicians, unavailableTechnicians, initialTicketId }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId ?? null);
  const [search, setSearch] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [shift, setShift] = useState("");
  const [partnerWhatsapp, setPartnerWhatsapp] = useState("");
  const [partnerOrderNumber, setPartnerOrderNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [manualMessage, setManualMessage] = useState<string | null>(null);
  const [manualMessageCopied, setManualMessageCopied] = useState(false);
  const [dispatchState, setDispatchState] = useState<DispatchState>("idle");
  const [dispatchDiagnostics, setDispatchDiagnostics] = useState<{ requestId?: string; phase?: string; code?: string; diagnosticCode?: string; dispatchId?: string; scheduleId?: string | null; persisted?: boolean; httpStatus?: number } | null>(null);
  const manualMessageRef = useRef<HTMLTextAreaElement>(null);
  const [lastDispatch, setLastDispatch] = useState<DispatchSummary | null>(null);
  const [resendingOrderId, setResendingOrderId] = useState<string | null>(null);
  const ordersByTicket = useMemo(() => new Map(orders.map((order) => [order.ticket_id, order])), [orders]);
  const locationsById = useMemo(() => new Map(locations.map((location) => [location.id, location])), [locations]);
  const contactsByLocationId = useMemo(() => new Map(locationContacts.map((contact) => [contact.location_id, contact])), [locationContacts]);
  const techniciansById = useMemo(() => new Map(technicians.map((technician) => [technician.id, technician])), [technicians]);
  const waiting = tickets.filter((ticket) => dispatchable.has(ticket.operational_status) && !ordersByTicket.has(ticket.id));
  const active = orders.filter((order) => activeStatuses.has(order.status));
  const selected = waiting.find((ticket) => ticket.id === selectedId);
  const options = selected ? technicians.filter((technician) => technician.organization_id === selected.organization_id) : [];
  const allSelectedOrganizationTechnicians = selected ? technicians.filter((technician) => technician.organization_id === selected.organization_id) : [];
  const filtered = waiting.filter((ticket) => `${ticket.ticket_number} ${ticket.title} ${locationsById.get(ticket.location_id)?.city ?? ""}`.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const effectiveLocationId = locationId || selected?.location_id || "";
  const selectedTechnician = techniciansById.get(technicianId);
  const nextOrders = orders.filter((order) => order.technician_id === technicianId && activeStatuses.has(order.status) && order.scheduled_at).sort((a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!));
  const nextAction = !selected
    ? { title: "Selecione um chamado", description: "Escolha um atendimento na fila para iniciar o planejamento." }
    : !selectedTechnician
      ? { title: "Escolha o técnico", description: "A disponibilidade final será verificada no despacho." }
      : !scheduledDate || !shift
        ? { title: "Defina data e horário", description: "Informe a janela em que o técnico deve atender." }
        : { title: "Agende e comunique", description: "Revise os dados e confirme para criar a visita." };

  function choose(ticket: Ticket) {
    setSelectedId(ticket.id);
    setTechnicianId("");
    setLocationId(ticket.location_id);
    setScheduledDate("");
    setShift("");
    setPartnerWhatsapp("");
    setPartnerOrderNumber("");
    setMessage("");
    setWhatsappUrl(null);
    setManualMessage(null);
    setManualMessageCopied(false);
    setDispatchState("idle");
    setDispatchDiagnostics(null);
  }

  async function dispatch(mode: "automatic" | "manual") {
    setDispatchState("validating");
    if (!selected) { setDispatchState("failed"); setMessage("Selecione um chamado na fila antes de agendar."); return; }
    if (!selectedTechnician || !technicianId) { setDispatchState("failed"); setMessage("Selecione um técnico ativo para continuar."); return; }
    if (!effectiveLocationId) { setDispatchState("failed"); setMessage("O chamado não possui um polo/localidade válido. Corrija o local antes de agendar."); return; }
    if (!scheduledDate) { setDispatchState("failed"); setMessage("Informe a data agendada."); return; }
    if (!shift || !shiftWindows[shift]) { setDispatchState("failed"); setMessage("Informe o período do atendimento."); return; }
    const normalizedPartnerWhatsapp = partnerWhatsapp.replace(/[^\d+]/g, "");
    if (selectedTechnician.is_partner && !/^\+?[1-9]\d{7,14}$/.test(normalizedPartnerWhatsapp)) {
      setDispatchState("failed");
      setMessage("Informe um WhatsApp válido para o técnico parceiro (DDD e número)."); return;
    }
    const shiftWindow = shiftWindows[shift];
    const plannedStartAt = new Date(`${scheduledDate}T${String(shiftWindow.start).padStart(2, "0")}:00`);
    const plannedEndAt = new Date(`${scheduledDate}T${String(shiftWindow.end).padStart(2, "0")}:00`);
    if (!Number.isFinite(plannedStartAt.getTime()) || !Number.isFinite(plannedEndAt.getTime()) || plannedEndAt <= plannedStartAt) {
      setDispatchState("failed");
      setMessage("Informe uma janela válida. O término deve ser posterior ao início.");
      return;
    }
    const recipient = whatsappRecipient(selectedTechnician.is_partner ? normalizedPartnerWhatsapp : (selectedTechnician.phone || selectedTechnician.mobile || ""));
    const clientRequestId = crypto.randomUUID();
    setSubmitting(true);
    setDispatchState("persisting");
    setMessage("");
    setManualMessage(null);
    setManualMessageCopied(false);
    setDispatchDiagnostics(null);
    const idempotencyKey = `${selected.id}:${technicianId}:${scheduledDate}:${shift}`;
    try {
      const response = await fetchWithTimeout("/api/field-service/dispatch", {
        method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
          ticketId: selected.id,
          technicianId,
          locationId: effectiveLocationId,
          plannedStartAt: plannedStartAt.toISOString(),
          plannedEndAt: plannedEndAt.toISOString(),
          localContactName: contactsByLocationId.get(locationId)?.name,
          localContactPhone: contactsByLocationId.get(locationId)?.mobile || contactsByLocationId.get(locationId)?.phone,
          partnerWhatsapp: selectedTechnician.is_partner ? normalizedPartnerWhatsapp : null,
          partnerOrderNumber: selectedTechnician.is_partner ? partnerOrderNumber : null,
          deliveryMode: mode,
          idempotencyKey,
          requestId: clientRequestId,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { code?: string; requestId?: string; phase?: string; diagnosticCode?: string; persisted?: boolean; dispatchId?: string; scheduleId?: string | null; messageText?: string };
        setDispatchState("failed");
        setDispatchDiagnostics({ ...result, requestId: result.requestId ?? clientRequestId, phase: result.phase ?? "response", diagnosticCode: result.diagnosticCode ?? (result.code ? undefined : "INVALID_ERROR_RESPONSE"), httpStatus: response.status });
        const diagnostic = [result.requestId ? `requestId ${result.requestId}` : null, result.phase ? `fase ${result.phase}` : null, result.diagnosticCode ? `db ${result.diagnosticCode}` : null].filter(Boolean).join(" · ");
        setMessage(`${dispatchErrors[result.code ?? ""] ?? `Despacho não concluído (${result.code ?? "erro desconhecido"}).`}${result.persisted ? " O despacho foi persistido; não repita sem atualizar a fila." : ""}${diagnostic ? ` [${diagnostic}]` : ""}`);
        if (result.messageText) setManualMessage(result.messageText);
        return;
      }
      const result = await response.json() as { success?: boolean; persisted?: boolean; metadataPersisted?: boolean; requestId?: string; dispatch?: { service_order_id?: string; order_number?: string; route_stop_id?: string }; dispatchId?: string; scheduleId?: string | null; deliveryMode?: string; messageStatus?: string; accessUrl?: string; messageText?: string; messageError?: { code?: string; diagnosticCode?: string }; phase?: string; diagnosticCode?: string };
      setDispatchDiagnostics({ requestId: result.requestId, phase: result.phase ?? "response", code: result.success === true ? result.messageError?.code : "INVALID_RESPONSE", diagnosticCode: result.diagnosticCode ?? result.messageError?.diagnosticCode, dispatchId: result.dispatchId ?? result.dispatch?.service_order_id, scheduleId: result.scheduleId ?? result.dispatch?.route_stop_id, persisted: result.persisted, httpStatus: response.status });
      const dispatchId = result.dispatchId ?? result.dispatch?.service_order_id;
      const scheduleId = result.scheduleId ?? result.dispatch?.route_stop_id;
      if (result.success !== true || result.persisted !== true || !dispatchId || !scheduleId) {
        setDispatchState("failed");
        setMessage(`O servidor não confirmou a persistência do despacho.${result.requestId ? ` [requestId ${result.requestId}]` : ""}`);
        return;
      }
      setDispatchState("persisted");
      const dispatchedTicket = selected;
      const dispatchedTechnician = selectedTechnician;
      const dispatchedLocation = locationsById.get(effectiveLocationId);
      const dispatchedContact = contactsByLocationId.get(effectiveLocationId);
      let accessUrl: string | null = result.accessUrl ?? null;
      let accessCode: string | null = null;

      // Manual delivery depends only on the persisted response and the
      // server-generated message. It must never depend on opening WhatsApp or
      // on a second access request.
      if (mode === "manual") {
        setDispatchState("preparing_message");
        const body = result.messageText?.trim();
        if (!body) {
          setDispatchState("failed");
          setMessage(`Despacho salvo, mas a mensagem não foi gerada. Não repita o despacho.${result.requestId ? ` [requestId ${result.requestId}]` : ""}`);
          return;
        }
        setManualMessage(body);
        setDispatchState("copying");
        try {
          if (!navigator.clipboard?.writeText) throw new Error("CLIPBOARD_UNAVAILABLE");
          await navigator.clipboard.writeText(body);
          setManualMessageCopied(true);
          setDispatchState("copied");
          setMessage(`Despacho salvo. Mensagem copiada. Ela ainda não foi enviada pelo WhatsApp. [dispatchId ${dispatchId} · scheduleId ${scheduleId}]`);
        } catch {
          setDispatchState("failed");
          window.setTimeout(() => manualMessageRef.current?.select(), 0);
          setMessage(`Despacho salvo. Não foi possível copiar automaticamente; use o campo abaixo e copie manualmente. A mensagem ainda não foi enviada pelo WhatsApp. [dispatchId ${dispatchId} · scheduleId ${scheduleId}]`);
        }
        return;
      }

      setDispatchState("preparing_message");
      if (!accessUrl && result.dispatch?.service_order_id) {
        try {
          const accessResponse = await fetchWithTimeout("/api/field-service/partner/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serviceOrderId: result.dispatch.service_order_id, validForMinutes: 480 }) }, 12000);
          const accessPayload = await accessResponse.json().catch(() => ({})) as { access?: { token?: string; code?: string }; code?: string; requestId?: string; phase?: string; diagnosticCode?: string };
          if (accessResponse.ok && accessPayload.access?.token && accessPayload.access.code) {
            accessUrl = `${window.location.origin}/field-service/partner/access#token=${encodeURIComponent(accessPayload.access.token)}&code=${encodeURIComponent(accessPayload.access.code)}`;
            accessCode = accessPayload.access.code;
          } else if (!accessResponse.ok) {
            const detail = [accessPayload.code, accessPayload.requestId ? `requestId ${accessPayload.requestId}` : null, accessPayload.phase, accessPayload.diagnosticCode ? `db ${accessPayload.diagnosticCode}` : null].filter(Boolean).join(" · ");
            setMessage(`A visita foi registrada, mas o acesso seguro não foi gerado${detail ? ` (${detail})` : ""}.`);
          }
        } catch { /* O despacho já foi persistido; a geração do acesso pode ser refeita pelo gestor. */ }
      }
      if (!accessUrl || !isShareableAccessLink(accessUrl)) {
        setDispatchState("failed");
        setMessage("A visita foi registrada, mas o link público seguro não foi gerado. Não foi aberto um link autenticado por engano; gere um novo acesso antes de comunicar o técnico.");
        if (result.messageText) { setManualMessage(result.messageText); window.setTimeout(() => manualMessageRef.current?.select(), 0); }
        return;
      }
      if (recipient) {
        const address = dispatchedLocation ? `${dispatchedLocation.name} · ${[dispatchedLocation.street, dispatchedLocation.street_number, dispatchedLocation.complement, dispatchedLocation.district, dispatchedLocation.postal_code, dispatchedLocation.city, dispatchedLocation.state_code].filter(Boolean).join(", ")}` : null;
        const body = result.messageText?.trim() || buildWhatsAppMessage({ technicianName: dispatchedTechnician.full_name, ticketNumber: dispatchedTicket.ticket_number, orderNumber: result.dispatch?.order_number ?? dispatchedTicket.ticket_number, partnerOrderNumber: partnerOrderNumber || null, requesterName: dispatchedTicket.requester_contact_name, requesterPhone: dispatchedTicket.requester_contact_phone, address, scheduledAt: plannedStartAt.toISOString(), description: dispatchedTicket.title, accessUrl });
        const url = buildWhatsAppUrl(recipient, body);
        if (!isWhatsAppConversationUrl(url)) {
          setDispatchState("failed");
          setMessage("O despacho foi salvo, mas a URL final do WhatsApp foi rejeitada por segurança. Use a mensagem manual exibida abaixo.");
          setManualMessage(body);
          setDispatchDiagnostics((current) => current ? { ...current, phase: "whatsapp_url_validation", diagnosticCode: "INVALID_WHATSAPP_URL" } : current);
          window.setTimeout(() => manualMessageRef.current?.select(), 0);
          return;
        }
        setWhatsappUrl(url);
        setDispatchState("opening_whatsapp");
        const opened = window.open(url, "_blank", "noopener,noreferrer");
        if (!opened) {
          setDispatchState("popup_blocked");
          setManualMessage(body);
          window.setTimeout(() => manualMessageRef.current?.select(), 0);
          setMessage(`Despacho salvo. O navegador bloqueou a nova aba; use “Abrir o WhatsApp manualmente” ou copie a mensagem. [dispatchId ${dispatchId} · scheduleId ${scheduleId}]`);
        } else {
          setMessage(`Despacho salvo. WhatsApp aberto para ${dispatchedTechnician.full_name}; o envio ainda depende da confirmação do operador. [dispatchId ${dispatchId} · scheduleId ${scheduleId}]`);
        }
        return;
      } else {
        setDispatchState("failed");
        setManualMessage(result.messageText ?? null);
        setMessage("Visita agendada, mas o técnico não possui telefone válido cadastrado para WhatsApp.");
      }
      setLastDispatch({ ticket: dispatchedTicket, technician: dispatchedTechnician, location: dispatchedLocation, contact: dispatchedContact, date: scheduledDate, shift, accessUrl, accessCode });
    } catch (error) {
      setDispatchState("failed");
      setMessage(error instanceof DOMException && error.name === "AbortError" ? "A operação demorou além do limite. Verifique a fila antes de tentar novamente; nenhum novo despacho foi confirmado nesta tentativa." : "Não foi possível concluir o despacho agora. A operação não foi confirmada; verifique a conexão e tente novamente.");
      setDispatchDiagnostics((current) => current ?? { requestId: clientRequestId, phase: "client_exception", diagnosticCode: error instanceof Error ? error.name : "UNKNOWN_CLIENT_ERROR", persisted: false });
    } finally {
      setSubmitting(false);
    }
  }

  async function copyManualMessage() {
    if (!manualMessage) return;
    setDispatchState("copying");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("CLIPBOARD_UNAVAILABLE");
      await navigator.clipboard.writeText(manualMessage);
      setManualMessageCopied(true);
      setDispatchState("copied");
      setMessage("Despacho salvo. Mensagem copiada novamente. Ela ainda não foi enviada pelo WhatsApp.");
    } catch {
      setDispatchState("failed");
      window.setTimeout(() => manualMessageRef.current?.select(), 0);
      setMessage("Despacho salvo. Selecione o texto abaixo e copie manualmente. A mensagem ainda não foi enviada pelo WhatsApp.");
    }
  }

  function resendLastDispatch() {
    if (!lastDispatch?.accessUrl || !isShareableAccessLink(lastDispatch.accessUrl)) {
      setMessage("O link seguro desta OS não está disponível para reenvio. Gere um novo acesso antes de comunicar.");
      return;
    }
    const phone = whatsappRecipient(lastDispatch.technician.is_partner ? partnerWhatsapp : (lastDispatch.technician.phone || lastDispatch.technician.mobile || ""));
    if (!phone) {
      setMessage("O técnico atual não possui um telefone válido cadastrado para WhatsApp.");
      return;
    }
    const address = lastDispatch.location ? `${lastDispatch.location.name} · ${[lastDispatch.location.street, lastDispatch.location.street_number, lastDispatch.location.complement, lastDispatch.location.district, lastDispatch.location.postal_code, lastDispatch.location.city, lastDispatch.location.state_code].filter(Boolean).join(", ")}` : "Localidade não informada";
    const body = buildWhatsAppMessage({ technicianName: lastDispatch.technician.full_name, ticketNumber: lastDispatch.ticket.ticket_number, orderNumber: lastDispatch.ticket.ticket_number, requesterName: lastDispatch.ticket.requester_contact_name, requesterPhone: lastDispatch.ticket.requester_contact_phone, address, scheduledAt: `${lastDispatch.date}T${String(shiftWindows[lastDispatch.shift]?.start ?? 8).padStart(2, "0")}:00:00-03:00`, description: lastDispatch.ticket.title, accessUrl: lastDispatch.accessUrl });
    const opened = window.open(`https://wa.me/${phone}?text=${encodeURIComponent(body)}`, "_blank", "noopener,noreferrer");
    if (!opened) void navigator.clipboard?.writeText(body);
    setMessage("Reenvio preparado com os dados atuais do técnico e do agendamento.");
  }

  async function resendOrder(order: Order) {
    const technician = techniciansById.get(order.technician_id ?? "");
    const ticket = tickets.find((item) => item.id === order.ticket_id);
    const location = ticket ? locationsById.get(ticket.location_id) : undefined;
    if (!technician || !ticket || !order.scheduled_at) { setMessage("Não é possível reenviar: técnico, chamado ou agendamento atual não encontrado."); return; }
    const phone = whatsappRecipient(technician.is_partner ? (order.partner_whatsapp || "") : (technician.phone || technician.mobile || ""));
    if (!phone) { setMessage("O técnico atual não possui um telefone válido cadastrado para WhatsApp."); return; }
    setResendingOrderId(order.id); setMessage("");
    try {
      const response = await fetch("/api/field-service/partner/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serviceOrderId: order.id, validForMinutes: 480 }) });
      const payload = await response.json().catch(() => ({})) as { access?: { token?: string; code?: string }; code?: string };
      if (!response.ok || !payload.access?.token || !payload.access.code) { setMessage("Não foi possível gerar um novo acesso seguro para esta OS. Atualize a fila e tente novamente."); return; }
      const accessUrl = `${window.location.origin}/field-service/partner/access#token=${encodeURIComponent(payload.access.token)}&code=${encodeURIComponent(payload.access.code)}`;
      if (!isShareableAccessLink(accessUrl)) { setMessage("O link seguro retornado não é válido para reenvio."); return; }
      const body = buildWhatsAppMessage({ technicianName: technician.full_name, ticketNumber: ticket.ticket_number, orderNumber: order.order_number, partnerOrderNumber: order.partner_order_number, requesterName: ticket.requester_contact_name, requesterPhone: ticket.requester_contact_phone, address: location ? `${location.name} · ${[location.street, location.street_number, location.complement, location.district, location.postal_code, location.city, location.state_code].filter(Boolean).join(", ")}` : null, scheduledAt: order.scheduled_at, description: ticket.title, accessUrl });
      const url = buildWhatsAppUrl(phone, body);
      setWhatsappUrl(url);
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) await navigator.clipboard?.writeText(body).catch(() => undefined);
      setMessage(`Reenvio preparado para ${technician.full_name} com os dados atuais da OS.`);
      // A comunicação não muda o estado operacional, mas invalida a leitura
      // local para que uma reatribuição/reagendamento concorrente apareça na fila.
      router.refresh();
    } catch { setMessage("Não foi possível conectar ao servidor para gerar o reenvio."); }
    finally { setResendingOrderId(null); }
  }

  return <div className="mt-6 space-y-5">
    {unlinkedTechnicians > 0 ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><span><strong>{unlinkedTechnicians} vínculo(s) legado(s) precisam ser regularizados.</strong> O despacho pode usar o técnico operacional ativo, mas revise o cadastro para completar a fonte administrativa.</span><Link href="/portal/technicians" className="font-semibold underline">Revisar cadastros</Link></div> : null}
    {waiting.length > 0 && !technicians.length && unavailableTechnicians > 0 ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950"><span><strong>Nenhum técnico está disponível para despacho.</strong> Existem {unavailableTechnicians} técnico(s) vinculado(s), mas com status indisponível. Habilite o despacho no cadastro antes de agendar.</span><Link href="/portal/technicians" className="font-semibold underline">Abrir técnicos</Link></div> : null}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores de Field Service">
      <Metric label="Aguardando despacho" count={waiting.length} />
      <Metric label="Agendadas" count={active.filter((order) => fieldStage(order.status, "order") === "scheduled").length} />
      <Metric label="Em campo" count={active.filter((order) => isInField(order.status, "order")).length} />
      <Link href="/portal/review" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-300"><span className="block text-sm text-slate-600">Aguardando validação</span><strong className="mt-1 block text-2xl text-slate-900">{pendingReviews.length}</strong></Link>
    </div>
    {message ? <div role="status" aria-live="polite" className="rounded-lg bg-sky-50 p-3 text-sm text-sky-950">{message}{whatsappUrl ? <><a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-2 block font-semibold underline">Abrir o WhatsApp manualmente</a><span className="mt-1 block text-xs">O OneIT não considera a mensagem enviada até que o WhatsApp seja confirmado pelo operador.</span></> : null}{dispatchDiagnostics ? <dl className="mt-3 grid gap-x-4 gap-y-1 border-t border-sky-200 pt-2 text-xs text-sky-900 sm:grid-cols-2"><div><dt className="font-semibold">Etapa</dt><dd>{dispatchDiagnostics.phase ?? "-"}</dd></div><div><dt className="font-semibold">HTTP</dt><dd>{dispatchDiagnostics.httpStatus ?? "-"}</dd></div><div><dt className="font-semibold">requestId</dt><dd className="break-all">{dispatchDiagnostics.requestId ?? "-"}</dd></div><div><dt className="font-semibold">Código</dt><dd>{dispatchDiagnostics.code ?? dispatchDiagnostics.diagnosticCode ?? "-"}</dd></div><div><dt className="font-semibold">Despacho</dt><dd className="break-all">{dispatchDiagnostics.dispatchId ?? "-"}</dd></div><div><dt className="font-semibold">Agendamento</dt><dd className="break-all">{dispatchDiagnostics.scheduleId ?? "-"}</dd></div><div><dt className="font-semibold">Persistência</dt><dd>{dispatchDiagnostics.persisted === true ? "confirmada" : dispatchDiagnostics.persisted === false ? "não confirmada" : "-"}</dd></div></dl> : null}</div> : null}
    {lastDispatch ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4" aria-label="Despacho confirmado"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Visita agendada e comunicação preparada</p><h2 className="mt-1 font-semibold text-emerald-950">{lastDispatch.ticket.ticket_number} · {lastDispatch.technician.full_name}</h2><p className="mt-1 text-sm text-emerald-900">{lastDispatch.location?.city ?? "Local não informado"} · {new Date(`${lastDispatch.date}T12:00:00`).toLocaleDateString("pt-BR")} · {shiftWindows[lastDispatch.shift]?.label ?? lastDispatch.shift}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={resendLastDispatch} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Reenviar pelo WhatsApp</button>{whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-800">Abrir WhatsApp</a> : null}</div></div><p className="mt-2 text-xs text-emerald-800">A visita foi salva. Se o navegador bloquear a nova aba, use “Abrir WhatsApp” para abrir a conversa com a mensagem preparada.</p></section> : null}
    <div className="flex justify-end"><button type="button" onClick={() => router.refresh()} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-900">Atualizar fila</button></div>
    <ScheduledOrderManagement orders={active} tickets={tickets} technicians={technicians} />
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-label="Fila de despacho" className="min-w-0 rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div><h2 className="font-semibold text-slate-900">Chamados para despacho</h2><p className="text-sm text-slate-500">Selecione um chamado para definir técnico, polo e horário.</p></div>
          <Link href="/portal/tickets" className="text-sm font-semibold text-sky-900 hover:underline">Abrir chamados</Link>
        </div>
        <div className="p-4"><label className="sr-only" htmlFor="field-search">Buscar chamado</label><input id="field-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar número, serviço ou cidade" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-700" /></div>
        {filtered.length ? <ul className="max-h-[34rem] divide-y divide-slate-100 overflow-y-auto" aria-label="Chamados aguardando despacho">{filtered.map((ticket) => { const location = locationsById.get(ticket.location_id); const isPending = pendingTicketStatuses.has(ticket.operational_status); const isSelected = selectedId === ticket.id; return <li key={ticket.id}><button type="button" onClick={() => choose(ticket)} aria-pressed={isSelected} aria-current={isSelected ? "true" : undefined} className={`w-full border-l-4 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-700 ${isSelected ? "border-l-sky-700 bg-sky-50 ring-1 ring-inset ring-sky-200" : "border-l-transparent"}`}><span className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-sky-950">{ticket.ticket_number}</strong><span className="flex items-center gap-2 text-xs text-slate-500">P{ticket.priority} · <span className={isPending ? "rounded-full border border-orange-400 bg-orange-50 px-2 py-0.5 font-semibold text-orange-800" : ""}>{ticketStatusLabel[ticket.operational_status] ?? ticket.operational_status}</span></span></span><span className="mt-1 block text-sm text-slate-800">{ticket.title}</span><span className="mt-1 block text-xs text-slate-500">{location ? `${location.name} · ${location.city}` : "Polo indisponível"}</span>{isSelected ? <span className="mt-2 inline-flex rounded-full bg-sky-700 px-2 py-0.5 text-[11px] font-bold text-white">CHAMADO SELECIONADO · planeje a visita ao lado</span> : null}</button></li>; })}</ul> : <p className="px-4 pb-6 text-sm text-slate-600">Nenhum chamado corresponde à busca ou aguarda despacho.</p>}
      </section>
      <aside aria-label="Planejar despacho" className="min-w-0 self-start rounded-xl border border-slate-200 bg-white p-5 xl:sticky xl:top-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900">Planejar visita</h2><p className="mt-1 text-xs text-slate-500">Selecione, agende e comunique em uma única etapa.</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">3 passos</span></div>
        <ol className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] font-medium text-slate-500" aria-label="Etapas do despacho"><li className={`rounded-md border px-2 py-2 ${selected ? "border-sky-200 bg-sky-50 text-sky-900" : "border-slate-200"}`}><span className="block text-xs font-bold">1</span>Selecionar</li><li className={`rounded-md border px-2 py-2 ${technicianId && scheduledDate && shift ? "border-sky-200 bg-sky-50 text-sky-900" : "border-slate-200"}`}><span className="block text-xs font-bold">2</span>Agendar</li><li className="rounded-md border border-slate-200 px-2 py-2"><span className="block text-xs font-bold">3</span>Comunicar</li></ol>
        {!selected ? <p className="mt-3 text-sm text-slate-600">Selecione um chamado na fila para ver as opções de despacho.</p> : <form onSubmit={(event) => { event.preventDefault(); void dispatch("automatic"); }} className="mt-4 space-y-4">
          <div><p className="text-sm font-semibold">{selected.ticket_number} · {selected.title}</p><p className="mt-1 text-sm text-slate-600">{locationsById.get(selected.location_id)?.city ?? "Local não definido"}</p></div>
          <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5"><p className="text-xs font-semibold uppercase tracking-wide text-sky-800">Próxima ação</p><p className="mt-1 text-sm font-semibold text-sky-950">{nextAction.title}</p><p className="mt-0.5 text-xs text-sky-900">{nextAction.description}</p></div>
          <div className="block text-sm font-medium"><span>Polo / localidade do chamado</span><div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800" aria-label="Polo ou localidade do chamado">{locationsById.get(effectiveLocationId)?.name ?? "Polo não informado"}{locationsById.get(effectiveLocationId)?.city ? ` · ${locationsById.get(effectiveLocationId)?.city}` : ""}</div><span className="mt-1 block text-xs font-normal text-slate-500">Puxado automaticamente do chamado. Para alterar, corrija a localidade no chamado antes do despacho.</span></div>
          <label className="block text-sm font-medium">Técnico<select required value={technicianId} onChange={(event) => { setTechnicianId(event.target.value); setPartnerWhatsapp(""); setPartnerOrderNumber(""); }} aria-describedby="dispatch-technician-help" className="mt-1 w-full rounded-lg border border-slate-300 p-2"><option value="">Selecione o técnico</option>{options.map((technician) => <option key={technician.id} value={technician.id}>{technician.full_name}{technician.is_partner ? " · Técnico parceiro" : ""} · {technician.base_city ?? "base não informada"} · {technicianStatusLabel[technician.status] ?? technician.status}</option>)}</select><span id="dispatch-technician-help" className="mt-1 block text-xs font-normal text-slate-500">Somente técnicos ativos da organização deste chamado aparecem aqui.</span></label>
          {selectedTechnician?.is_partner ? <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Dados da atribuição parceira</p><label className="block text-sm font-medium text-amber-950">WhatsApp do técnico parceiro<input required value={partnerWhatsapp} onChange={(event) => setPartnerWhatsapp(event.target.value)} inputMode="tel" placeholder="+55 (11) 99999-9999" className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-2" /><span className="mt-1 block text-xs font-normal">Informe o número que receberá este atendimento; ele não será substituído pelo telefone cadastrado.</span></label><label className="block text-sm font-medium text-amber-950">OS do técnico parceiro <span className="font-normal">(opcional)</span><input value={partnerOrderNumber} onChange={(event) => setPartnerOrderNumber(event.target.value)} placeholder="Ex.: ABC-000123" className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-2" /><span className="mt-1 block text-xs font-normal">A identificação será preservada exatamente como informada.</span></label></div> : null}
          {selected && !options.length ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">Nenhum técnico elegível para esta organização. {allSelectedOrganizationTechnicians.length ? "Os técnicos cadastrados estão indisponíveis; habilite o cadastro ou ajuste o status operacional." : "Cadastre um técnico nesta organização antes de agendar a visita."} <Link href="/portal/technicians" className="font-semibold underline">Abrir técnicos</Link></p> : null}
          {selectedTechnician ? <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><strong className="text-slate-800">Agenda conhecida de {selectedTechnician.full_name}</strong>{nextOrders.length ? <ul className="mt-2 space-y-1">{nextOrders.slice(0, 5).map((order) => <li key={order.id}>{new Date(order.scheduled_at!).toLocaleString("pt-BR")} · {order.order_number}</li>)}</ul> : <p className="mt-1">Nenhuma OS ativa agendada nesta lista.</p>}<p className="mt-2">A disponibilidade final e o conflito de horário são verificados no despacho.</p><p className="mt-3 font-medium text-slate-700">WhatsApp do técnico: {selectedTechnician.mobile || selectedTechnician.phone || "não cadastrado"}</p></div> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1"><label className="block text-sm font-medium">Data agendada<input required type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label><label className="block text-sm font-medium">Horário<select required value={shift} onChange={(event) => setShift(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2"><option value="">Selecione o período</option>{Object.entries(shiftWindows).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label></div>
          <p className="text-xs text-slate-500">A agenda registra a janela do período escolhido e valida conflitos automaticamente.</p>
          <button type="submit" disabled={submitting} className="w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-600 hover:shadow-md disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none">{submitting ? (dispatchStateLabel(dispatchState) || "Salvando despacho…") : "Agendar visita e encaminhar por WhatsApp"}</button>
          <button type="button" disabled={submitting} onClick={() => void dispatch("manual")} className="w-full rounded-xl border border-sky-800 bg-white px-4 py-3 text-sm font-bold text-sky-900 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? (dispatchStateLabel(dispatchState) || "Salvando despacho…") : dispatchState === "copied" ? "Mensagem copiada" : "Vincular manualmente e copiar mensagem"}</button>
          <p className="text-xs text-slate-600">Salva o técnico e o agendamento e copia uma mensagem pronta para envio manual pelo WhatsApp.</p>
          {manualMessage ? <div className="rounded-lg border border-sky-200 bg-sky-50 p-3" role="status" aria-live="polite"><p className="text-sm font-semibold text-sky-950">Despacho salvo com sucesso</p><p className="text-xs text-sky-900">Técnico: {selectedTechnician?.full_name ?? "-"} · Data: {scheduledDate || "-"} · Horário: {shiftWindows[shift]?.label ?? (shift || "-")}</p><p className="text-xs text-sky-900">Estado: {dispatchStateLabel(dispatchState) || "Mensagem pronta para envio manual"}. {manualMessageCopied ? "Mensagem copiada." : "A mensagem está disponível para cópia manual."} Ela ainda não foi enviada ao técnico pelo WhatsApp.</p><textarea ref={manualMessageRef} readOnly value={manualMessage} rows={8} className="mt-2 w-full rounded border border-sky-200 bg-white p-2 text-xs text-slate-800" aria-label="Mensagem pronta para envio manual"/><button type="button" onClick={() => void copyManualMessage()} className="mt-2 rounded border border-sky-800 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-white">Copiar mensagem novamente</button></div> : null}
        </form>}
      </aside>
    </div>
    <section className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Visitas agendadas e em campo</h2><Link href="/portal/routes" className="text-sm font-semibold text-sky-900 hover:underline">Ver rotas</Link></div>{active.length ? <ul className="mt-3 divide-y divide-slate-100">{active.slice(0, 30).map((order) => { const ticket = tickets.find((item) => item.id === order.ticket_id); const technician = techniciansById.get(order.technician_id ?? ""); const detailHref = `/portal/tickets/${order.ticket_id}?orderId=${encodeURIComponent(order.id)}&from=field-service`; return <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><Link href={detailHref} className="font-semibold text-[#0b4a64] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b4a64]">{order.order_number}</Link> · {ticket?.title ?? "Chamado associado"}<span className="ml-2 text-slate-500">{technician?.full_name ?? "Técnico não identificado"}</span></span><span className="flex flex-wrap items-center gap-2 text-slate-600"><span>{statusLabel[order.status] ?? order.status}</span><Link href={detailHref} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-[#0b4a64] hover:bg-slate-50">Abrir OS</Link><button type="button" onClick={() => void resendOrder(order)} disabled={resendingOrderId === order.id} className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">{resendingOrderId === order.id ? "Preparando…" : "Reenviar pelo WhatsApp"}</button></span></li>; })}</ul> : <p className="mt-3 text-sm text-slate-600">Nenhuma visita agendada ou em campo agora.</p>}</section>
  </div>;
}

function Metric({ label, count }: { label: string; count: number }) { return <div className="rounded-xl border border-slate-200 bg-white p-4"><span className="block text-sm text-slate-600">{label}</span><strong className="mt-1 block text-2xl text-slate-900">{count}</strong></div>; }
