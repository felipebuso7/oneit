"use client";

import Link from "next/link";
import { fieldStage, isInField } from "@/domain/dashboard/field-stage";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { isShareableAccessLink, whatsappRecipient } from "@/lib/field-service/dispatch-sharing";
import { buildWhatsAppMessage, buildWhatsAppUrl } from "@/lib/field-service/whatsapp-message";
import { ScheduledOrderManagement } from "@/components/field-service/scheduled-order-management";

type Ticket = { id: string; organization_id: string; customer_id: string; customer_name?: string | null; location_id: string; ticket_number: string; servicenow_number?: string | null; title: string; priority: number; operational_status: string; opened_at: string; requester_contact_name?: string | null; requester_contact_phone?: string | null };
type Order = { id: string; organization_id: string; ticket_id: string; order_number: string; status: string; technician_id: string | null; scheduled_at: string | null; partner_whatsapp?: string | null; partner_order_number?: string | null };
type Technician = { id: string; organization_id: string; full_name: string; phone?: string | null; mobile?: string | null; status: string; base_city: string | null; active: boolean; is_partner?: boolean };
type Location = { id: string; organization_id: string; customer_id: string; name: string; street: string | null; street_number: string | null; complement?: string | null; district?: string | null; postal_code?: string | null; city: string; state_code: string | null; active: boolean };
type LocationContact = { id: string; location_id: string; name: string; phone: string | null; mobile: string | null; active: boolean };

type Review = { id: string; organization_id: string; service_order_id: string; status: string };
type Props = { tickets: Ticket[]; orders: Order[]; technicians: Technician[]; locations: Location[]; locationContacts: LocationContact[]; pendingReviews: Review[]; unlinkedTechnicians: number; unavailableTechnicians: number; initialTicketId?: string };
type DispatchSummary = { ticket: Ticket; technician: Technician; location: Location | undefined; contact: LocationContact | undefined; date: string; shift: string; accessUrl: string | null; accessCode: string | null; dispatchId: string; scheduleId: string };
type DispatchDiagnostic = { phase: string; endpoint: string; httpStatus: number | null; code: string; message: string };
const dispatchSteps = ["Selecionar chamado", "Conferir dados", "Escolher técnico", "Escolher data", "Escolher horário", "Confirmar agendamento", "Enviar ou copiar mensagem"];

const dispatchable = new Set(["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED"]);
const activeStatuses = new Set(["DISPATCHED", "TRAVELING", "CHECKED_IN", "IN_SERVICE"]);
const statusLabel: Record<string, string> = { DISPATCHED: "Agendada", TRAVELING: "Em deslocamento", CHECKED_IN: "No local", IN_SERVICE: "Em atendimento", COMPLETED: "Aguardando validação", VALIDATED: "Validada" };
const ticketStatusLabel: Record<string, string> = { NEW: "Aberto", TRIAGE: "Em triagem", AWAITING_SCHEDULING: "Aguardando despacho", SCHEDULED: "Agendado", ASSIGNED: "Atribuído" };
const technicianStatusLabel: Record<string, string> = { AVAILABLE: "Disponível", UNAVAILABLE: "Indisponível", BUSY: "Em atendimento", ON_LEAVE: "Em afastamento" };
function ticketStatusKind(status: string) {
  if (status === "SCHEDULED") return "scheduled";
  if (status === "ASSIGNED") return "assigned";
  if (["TRIAGE", "AWAITING_SCHEDULING"].includes(status)) return "attention";
  return "new";
}
const shiftWindows: Record<string, { label: string; start: number; end: number }> = { MORNING: { label: "Manhã · 08:00–12:00", start: 8, end: 12 }, AFTERNOON: { label: "Tarde · 13:00–18:00", start: 13, end: 18 }, NIGHT: { label: "Noite · 19:00–22:00", start: 19, end: 22 } };
const dispatchErrors: Record<string, string> = {
  SCHEDULE_CONFLICT: "O técnico já possui atendimento nesse horário. Escolha outra janela.",
  DISPATCH_STATE_CONFLICT: "O chamado mudou ou já possui OS. Atualize a fila.",
  DISPATCH_NOT_AUTHORIZED: "Seu perfil não pode despachar este chamado.",
  DISPATCH_REFERENCE_INVALID: "Confira técnico, polo e horários selecionados.",
  PARTNER_WHATSAPP_REQUIRED: "Informe o WhatsApp do técnico parceiro para encaminhar este atendimento.",
};

export function DispatchWorkspace({ tickets, orders, technicians, locations, locationContacts, pendingReviews, unlinkedTechnicians, unavailableTechnicians, initialTicketId }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId ?? null);
  const [search, setSearch] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [locationId, setLocationId] = useState(() => initialTicketId ? tickets.find((ticket) => ticket.id === initialTicketId)?.location_id ?? "" : "");
  const [scheduledDate, setScheduledDate] = useState("");
  const [shift, setShift] = useState("");
  const [partnerWhatsapp, setPartnerWhatsapp] = useState("");
  const [partnerOrderNumber, setPartnerOrderNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [diagnostic, setDiagnostic] = useState<DispatchDiagnostic | null>(null);
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);
  const [whatsappMessage, setWhatsappMessage] = useState("");
  const [copyFallback, setCopyFallback] = useState(false);
  const [communicationStatus, setCommunicationStatus] = useState<"pending" | "opened" | "copied">("pending");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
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
  const filtered = waiting.filter((ticket) => `${ticket.servicenow_number ?? ""} ${ticket.ticket_number} ${ticket.title} ${ticket.requester_contact_name ?? ""} ${ticket.customer_name ?? ""} ${locationsById.get(ticket.location_id)?.name ?? ""} ${locationsById.get(ticket.location_id)?.city ?? ""}`.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const selectedTechnician = techniciansById.get(technicianId);
  const nextOrders = orders.filter((order) => order.technician_id === technicianId && activeStatuses.has(order.status) && order.scheduled_at).sort((a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!));
  const currentStep = lastDispatch ? 6 : !selected ? 0 : !detailsConfirmed ? 1 : !selectedTechnician ? 2 : !scheduledDate ? 3 : !shift ? 4 : 5;
  const nextAction = lastDispatch
    ? { title: "Envie ou copie a mensagem", description: "O agendamento já está persistido. A comunicação é uma etapa separada." }
    : !selected
      ? { title: "Selecione um chamado", description: "A fila mostra apenas chamados elegíveis para despacho." }
      : !detailsConfirmed
        ? { title: "Confira os dados do chamado", description: "Verifique solicitante, empresa, local e serviço antes de seguir." }
        : !selectedTechnician
          ? { title: "Escolha o técnico", description: "A disponibilidade final será verificada ao confirmar o agendamento." }
          : !scheduledDate
            ? { title: "Escolha a data", description: "Informe o dia da visita." }
            : !shift
              ? { title: "Escolha o horário", description: "Selecione o período de atendimento." }
              : { title: "Confirme o agendamento", description: "A visita será salva antes de preparar o WhatsApp." };

  function choose(ticket: Ticket) {
    setSelectedId(ticket.id);
    setLastDispatch(null);
    setTechnicianId("");
    setLocationId(ticket.location_id);
    setScheduledDate("");
    setShift("");
    setPartnerWhatsapp("");
    setPartnerOrderNumber("");
    setDetailsConfirmed(false);
    setDiagnostic(null);
    setMessage("");
    setWhatsappUrl(null);
    setWhatsappMessage("");
    setCopyFallback(false);
    setCommunicationStatus("pending");
  }

  function clearSelection() {
    setSelectedId(null);
    setTechnicianId("");
    setLocationId("");
    setScheduledDate("");
    setShift("");
    setPartnerWhatsapp("");
    setPartnerOrderNumber("");
    setDetailsConfirmed(false);
    setDiagnostic(null);
    setMessage("");
  }

  async function dispatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!selected) { setMessage("Selecione um chamado na fila antes de agendar."); return; }
    if (!detailsConfirmed) { setMessage("Confira os dados do chamado antes de agendar."); return; }
    if (!selectedTechnician || !technicianId) { setMessage("Selecione um técnico ativo para continuar."); return; }
    if (!locationId) { setMessage("O chamado não possui um polo/localidade válido. Corrija o local antes de agendar."); return; }
    if (!scheduledDate) { setMessage("Informe a data agendada."); return; }
    if (!shift || !shiftWindows[shift]) { setMessage("Informe o período do atendimento."); return; }
    const normalizedPartnerWhatsapp = partnerWhatsapp.replace(/[^\d+]/g, "");
    if (selectedTechnician.is_partner && !/^\+?[1-9]\d{7,14}$/.test(normalizedPartnerWhatsapp)) {
      setMessage("Informe um WhatsApp válido para o técnico parceiro (DDD e número)."); return;
    }
    const shiftWindow = shiftWindows[shift];
    const plannedStartAt = new Date(`${scheduledDate}T${String(shiftWindow.start).padStart(2, "0")}:00`);
    const plannedEndAt = new Date(`${scheduledDate}T${String(shiftWindow.end).padStart(2, "0")}:00`);
    if (!Number.isFinite(plannedStartAt.getTime()) || !Number.isFinite(plannedEndAt.getTime()) || plannedEndAt <= plannedStartAt) {
      setMessage("Informe uma janela válida. O término deve ser posterior ao início.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    setDiagnostic(null);
    let currentPhase = "Salvar agendamento";
    let currentEndpoint = "POST /api/field-service/dispatch";
    try {
      const response = await fetch("/api/field-service/dispatch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selected.id,
          technicianId,
          locationId,
          plannedStartAt: plannedStartAt.toISOString(),
          plannedEndAt: plannedEndAt.toISOString(),
          localContactName: contactsByLocationId.get(locationId)?.name,
          localContactPhone: contactsByLocationId.get(locationId)?.mobile || contactsByLocationId.get(locationId)?.phone,
          partnerWhatsapp: selectedTechnician.is_partner ? normalizedPartnerWhatsapp : null,
          partnerOrderNumber: selectedTechnician.is_partner ? partnerOrderNumber : null,
        }),
      });
      const result = await response.json().catch(() => null) as {
        success?: boolean;
        persisted?: boolean;
        dispatchId?: string;
        scheduleId?: string;
        code?: string;
        dispatch?: { service_order_id?: string; route_stop_id?: string; order_number?: string };
      } | null;
      if (!response.ok) {
        const code = result?.code ?? "EMPTY_OR_INVALID_RESPONSE";
        const errorMessage = dispatchErrors[code] ?? `O servidor não confirmou o agendamento (${code}). Atualize a fila antes de tentar novamente.`;
        setDiagnostic({ phase: "Salvar agendamento", endpoint: currentEndpoint, httpStatus: response.status, code, message: errorMessage });
        setMessage(errorMessage);
        return;
      }
      const dispatchId = result?.dispatchId ?? result?.dispatch?.service_order_id;
      const scheduleId = result?.scheduleId ?? result?.dispatch?.route_stop_id;
      if (result?.success !== true || result.persisted !== true || !dispatchId || !scheduleId || !result.dispatch?.service_order_id) {
        const code = result ? "PERSISTENCE_CONFIRMATION_INCOMPLETE" : "EMPTY_OR_INVALID_RESPONSE";
        const errorMessage = "O servidor não confirmou todos os dados do agendamento. Atualize a fila e confira a OS antes de tentar novamente.";
        setDiagnostic({ phase: "Confirmar persistência", endpoint: currentEndpoint, httpStatus: response.status, code, message: errorMessage });
        setMessage(errorMessage);
        return;
      }
      const dispatchedTicket = selected;
      const dispatchedTechnician = selectedTechnician;
      const dispatchedLocation = locationsById.get(locationId);
      const dispatchedContact = contactsByLocationId.get(locationId);
      const confirmedDispatch: DispatchSummary = {
        ticket: dispatchedTicket,
        technician: dispatchedTechnician,
        location: dispatchedLocation,
        contact: dispatchedContact,
        date: scheduledDate,
        shift,
        accessUrl: null,
        accessCode: null,
        dispatchId,
        scheduleId,
      };
      setLastDispatch(confirmedDispatch);
      setWhatsappUrl(null);
      setWhatsappMessage("");
      setCopyFallback(false);
      setCommunicationStatus("pending");
      let accessUrl: string | null = null;
      let accessCode: string | null = null;
      currentPhase = "Preparar acesso do técnico";
      currentEndpoint = "POST /api/field-service/partner/access";
      try {
        const accessResponse = await fetch("/api/field-service/partner/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serviceOrderId: dispatchId, validForMinutes: 480 }) });
        const accessPayload = await accessResponse.json().catch(() => ({})) as { access?: { token?: string; code?: string }; code?: string };
        if (accessResponse.ok && accessPayload.access?.token && accessPayload.access.code) {
          accessUrl = `${window.location.origin}/field-service/partner/access#token=${encodeURIComponent(accessPayload.access.token)}&code=${encodeURIComponent(accessPayload.access.code)}`;
          accessCode = accessPayload.access.code;
        } else {
          setDiagnostic({ phase: currentPhase, endpoint: currentEndpoint, httpStatus: accessResponse.status, code: accessPayload.code ?? "PARTNER_ACCESS_UNAVAILABLE", message: "O agendamento foi salvo, mas não foi possível gerar o acesso seguro do técnico. Gere o acesso pela OS antes de enviar a mensagem." });
        }
      } catch {
        setDiagnostic({ phase: currentPhase, endpoint: currentEndpoint, httpStatus: null, code: "PARTNER_ACCESS_NETWORK_ERROR", message: "O agendamento foi salvo, mas houve uma falha de conexão ao gerar o acesso seguro. Gere o acesso pela OS antes de enviar a mensagem." });
      }
      if (!accessUrl || !isShareableAccessLink(accessUrl)) {
        setMessage("Agendamento confirmado e persistido. O link seguro não foi preparado; gere um novo acesso à OS antes de comunicar o técnico.");
        setSelectedId(null);
        router.refresh();
        return;
      }
      const recipient = whatsappRecipient(dispatchedTechnician.is_partner ? normalizedPartnerWhatsapp : (dispatchedTechnician.phone || dispatchedTechnician.mobile || ""));
      const address = dispatchedLocation ? `${dispatchedLocation.name} · ${[dispatchedLocation.street, dispatchedLocation.street_number, dispatchedLocation.complement, dispatchedLocation.district, dispatchedLocation.postal_code, dispatchedLocation.city, dispatchedLocation.state_code].filter(Boolean).join(", ")}` : "Localidade não informada";
      const body = buildWhatsAppMessage({ technicianName: dispatchedTechnician.full_name, ticketNumber: dispatchedTicket.ticket_number, orderNumber: result.dispatch?.order_number ?? dispatchedTicket.ticket_number, partnerOrderNumber: partnerOrderNumber || null, customer: dispatchedTicket.customer_name, unit: dispatchedLocation?.name, requesterName: dispatchedTicket.requester_contact_name, requesterPhone: dispatchedTicket.requester_contact_phone, address, scheduledAt: plannedStartAt.toISOString(), description: dispatchedTicket.title, accessUrl });
      setWhatsappMessage(body);
      setLastDispatch({ ...confirmedDispatch, accessUrl, accessCode });
      if (recipient) {
        const url = buildWhatsAppUrl(recipient, body);
        setWhatsappUrl(url);
        setMessage(`Agendamento confirmado no servidor para ${dispatchedTechnician.full_name}. A mensagem está pronta; escolha abrir o WhatsApp ou copiá-la.`);
      } else {
        setMessage("Agendamento confirmado no servidor. O técnico não possui telefone válido para WhatsApp; copie a mensagem e encaminhe pelo canal adequado.");
      }
      setSelectedId(null);
      router.refresh();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Não foi possível conectar ao servidor. Confira a conexão antes de tentar novamente.";
      setDiagnostic({ phase: currentPhase, endpoint: currentEndpoint, httpStatus: null, code: "NETWORK_OR_CLIENT_ERROR", message: errorMessage });
      setMessage(errorMessage);
    } finally {
      setSubmitting(false);
    }
  }

  async function copyPreparedMessage() {
    if (!whatsappMessage) return;
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopyFallback(false);
      setCommunicationStatus("copied");
      setMessage("Mensagem copiada. O agendamento continua salvo; confirme o envio no WhatsApp.");
    } catch {
      setCopyFallback(true);
      setMessage("Não foi possível copiar automaticamente. Selecione a mensagem exibida e copie manualmente.");
    }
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

  return <div className={`dispatch-workspace${selected ? " dispatch-workspace--selected" : ""} mt-4`}>
    {unlinkedTechnicians > 0 ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><span><strong>{unlinkedTechnicians} vínculo(s) legado(s) precisam ser regularizados.</strong> O técnico operacional ativo ainda pode ser usado no despacho.</span><Link href="/portal/technicians" className="font-semibold underline">Revisar cadastros</Link></div> : null}
    {waiting.length > 0 && !technicians.length && unavailableTechnicians > 0 ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950"><span><strong>Nenhum técnico está disponível para despacho.</strong> Os técnicos vinculados estão indisponíveis.</span><Link href="/portal/technicians" className="font-semibold underline">Abrir técnicos</Link></div> : null}

    <div className="dispatch-metrics" aria-label="Resumo da operação">
      <Metric label="Aguardando despacho" count={waiting.length} />
      <Metric label="Agendadas" count={active.filter((order) => fieldStage(order.status, "order") === "scheduled").length} />
      <Metric label="Em campo" count={active.filter((order) => isInField(order.status, "order")).length} />
      <Link href="/portal/review" className="dispatch-metric dispatch-metric--link"><span>Aguardando validação</span><strong>{pendingReviews.length}</strong></Link>
      <button type="button" onClick={() => router.refresh()} className="dispatch-refresh oneit-action oneit-action--secondary">Atualizar fila</button>
    </div>

    {message && !diagnostic ? <div role="status" aria-live="polite" className="dispatch-message">{message}</div> : null}
    {diagnostic ? <div role={lastDispatch ? "status" : "alert"} aria-live="polite" className={lastDispatch ? "dispatch-diagnostic dispatch-diagnostic--saved" : "dispatch-diagnostic"}>
      <strong>{lastDispatch ? "O agendamento está salvo; a comunicação precisa de atenção." : "Não foi possível confirmar o agendamento."}</strong>
      <p>{diagnostic.message}</p>
      <dl><div><dt>Etapa</dt><dd>{diagnostic.phase}</dd></div><div><dt>Endpoint</dt><dd>{diagnostic.endpoint}</dd></div><div><dt>HTTP</dt><dd>{diagnostic.httpStatus ?? "Sem resposta"}</dd></div><div><dt>Código</dt><dd>{diagnostic.code}</dd></div></dl>
    </div> : null}

    {lastDispatch ? <section className="dispatch-confirmation" aria-label="Despacho confirmado">
      <div className="dispatch-confirmation__heading"><div><p className="dispatch-confirmation__eyebrow">Persistência confirmada pelo servidor</p><h2>Visita agendada</h2><p>{lastDispatch.ticket.servicenow_number ? `ServiceNow ${lastDispatch.ticket.servicenow_number} · ` : ""}FSM {lastDispatch.ticket.ticket_number} · {lastDispatch.technician.full_name}</p></div><span className="dispatch-confirmation__status">Salvo</span></div>
      <div className="dispatch-confirmation__ids"><span>Despacho <strong>{lastDispatch.dispatchId}</strong></span><span>Agendamento <strong>{lastDispatch.scheduleId}</strong></span></div>
      <p className="dispatch-confirmation__schedule">{lastDispatch.location?.name ?? "Local não informado"} · {new Date(`${lastDispatch.date}T12:00:00`).toLocaleDateString("pt-BR")} · {shiftWindows[lastDispatch.shift]?.label ?? lastDispatch.shift}</p>
      <p className="dispatch-confirmation__message">A mensagem está pronta. O agendamento já foi salvo; o envio só será considerado concluído após confirmação no WhatsApp.</p>
      {whatsappUrl || whatsappMessage ? <div className="dispatch-communication">
        {whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={() => { setCommunicationStatus("opened"); setMessage("WhatsApp aberto em uma nova guia; o envio ainda não foi confirmado."); }} className="dispatch-open-whatsapp oneit-action oneit-action--primary">Abrir WhatsApp</a> : null}
        <button type="button" onClick={() => void copyPreparedMessage()} className="dispatch-copy-message oneit-action oneit-action--secondary">{communicationStatus === "copied" ? "Copiar novamente" : "Copiar mensagem"}</button>
      </div> : submitting ? <p className="dispatch-confirmation__message">Agendamento salvo. Preparando acesso e mensagem…</p> : <p className="dispatch-confirmation__message">O acesso seguro do técnico não foi preparado. Gere um novo acesso à OS antes de comunicar.</p>}
      {copyFallback && whatsappMessage ? <label className="dispatch-copy-fallback">Mensagem para cópia manual<textarea readOnly value={whatsappMessage} onFocus={(event) => event.currentTarget.select()} rows={6} /></label> : null}
    </section> : null}

    <div className="dispatch-workflow">
      <section aria-label="Fila de despacho" className="dispatch-queue">
        <div className="dispatch-queue__header"><div><h2>Chamados para despacho</h2><p>{waiting.length} aguardando agendamento</p></div><Link href="/portal/tickets" className="dispatch-secondary-link">Abrir chamados</Link></div>
        <label className="dispatch-search" htmlFor="field-search"><span className="sr-only">Buscar chamado</span><input id="field-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ServiceNow, FSM, serviço ou cidade" /></label>
        {filtered.length ? <ul className="dispatch-ticket-list" aria-label="Chamados aguardando despacho">{filtered.map((ticket) => {
          const location = locationsById.get(ticket.location_id);
          const isSelected = selectedId === ticket.id;
          return <li key={ticket.id}><button type="button" onClick={() => choose(ticket)} aria-pressed={isSelected} className={`dispatch-ticket${isSelected ? " dispatch-ticket--selected" : ""}`}>
            <span className="dispatch-ticket__identifiers"><strong>{ticket.servicenow_number ? `ServiceNow ${ticket.servicenow_number}` : "ServiceNow não informado"}</strong><span>FSM {ticket.ticket_number}</span></span>
            <span className="dispatch-ticket__meta"><span className={`dispatch-ticket__status dispatch-ticket__status--${ticketStatusKind(ticket.operational_status)}`}>{ticketStatusLabel[ticket.operational_status] ?? ticket.operational_status}</span><span className="dispatch-ticket__priority">P{ticket.priority}</span></span>
            <span className="dispatch-ticket__title">{ticket.title}</span>
            <span className="dispatch-ticket__local">{ticket.requester_contact_name ?? "Solicitante não informado"} · {ticket.customer_name ?? "Empresa não identificada"} · {location ? `${location.name} · ${location.city}` : "Polo indisponível"}</span>
          </button></li>;
        })}</ul> : <p className="dispatch-queue__empty">Nenhum chamado corresponde à busca ou está aguardando despacho.</p>}
      </section>

      <aside aria-label="Planejamento do agendamento" className="dispatch-planner">
        <div className="dispatch-planner__header"><div><h2>Agendar visita</h2><p>Conferência, técnico e horário em sequência.</p></div>{selected ? <button type="button" onClick={clearSelection} className="dispatch-secondary-link oneit-action oneit-action--secondary">Trocar chamado</button> : null}</div>
        <div className="dispatch-step-status" role="status" aria-live="polite">
          <span>Etapa {currentStep + 1} de {dispatchSteps.length}</span>
          <strong>{dispatchSteps[currentStep]}</strong>
          <div className="dispatch-step-status__bar" aria-hidden="true">{dispatchSteps.map((step, index) => <span key={step} className={index <= currentStep ? "is-current" : ""} />)}</div>
        </div>
        <p className="dispatch-next-action"><span>Próxima ação</span><strong>{nextAction.title}</strong><small>{nextAction.description}</small></p>

        {!selected ? <p className="dispatch-planner__empty">Selecione um chamado na fila para conferir os dados e iniciar o agendamento.</p> : <div className="dispatch-plan">
          <section className="dispatch-ticket-review" aria-label="Dados do chamado selecionado">
            <div className="dispatch-ticket-review__heading"><div><span>ServiceNow</span><strong>{selected.servicenow_number ?? "Não informado"}</strong></div><div className="dispatch-ticket-review__secondary"><span>FSM {selected.ticket_number}</span><span className={`dispatch-ticket__status dispatch-ticket__status--${ticketStatusKind(selected.operational_status)}`}>{ticketStatusLabel[selected.operational_status] ?? selected.operational_status}</span></div></div>
            <h3><span>Serviço</span>{selected.title}</h3>
            <dl className="dispatch-ticket-review__grid">
              <div><dt>Solicitante</dt><dd>{selected.requester_contact_name ?? "Não informado"}{selected.requester_contact_phone ? <small>{selected.requester_contact_phone}</small> : null}</dd></div>
              <div><dt>Empresa</dt><dd>{selected.customer_name ?? "Não identificada"}</dd></div>
              <div><dt>Polo</dt><dd>{locationsById.get(selected.location_id)?.name ?? "Não informado"}</dd></div>
              <div><dt>Endereço</dt><dd>{formatLocationAddress(locationsById.get(selected.location_id))}</dd></div>
            </dl>
          </section>

          {!detailsConfirmed ? <div className="dispatch-review-action">
            {!locationsById.get(selected.location_id) ? <p role="alert">Este chamado não tem polo/localidade válido. Corrija o chamado antes de agendar.</p> : <p>Confira ServiceNow, solicitante, empresa, polo, endereço e serviço.</p>}
            <button type="button" disabled={!locationsById.get(selected.location_id)} onClick={() => { setDetailsConfirmed(true); setMessage(""); }} className="dispatch-review-button oneit-action oneit-action--secondary">Confirmar dados do chamado</button>
          </div> : <form onSubmit={dispatch} className="dispatch-form">
            <label className="dispatch-field" htmlFor="dispatch-technician"><span>3. Técnico</span><select id="dispatch-technician" required value={technicianId} onChange={(event) => { setTechnicianId(event.target.value); setScheduledDate(""); setShift(""); setPartnerWhatsapp(""); setPartnerOrderNumber(""); }} aria-describedby="dispatch-technician-help"><option value="">Selecione o técnico</option>{options.map((technician) => <option key={technician.id} value={technician.id}>{technician.full_name}{technician.is_partner ? " · Técnico parceiro" : ""} · {technician.base_city ?? "base não informada"} · {technicianStatusLabel[technician.status] ?? technician.status}</option>)}</select><small id="dispatch-technician-help">Somente técnicos ativos da organização deste chamado.</small></label>
            {selectedTechnician ? <details className="dispatch-known-agenda"><summary>Agenda conhecida de {selectedTechnician.full_name}</summary>{nextOrders.length ? <ul>{nextOrders.slice(0, 5).map((order) => <li key={order.id}>{new Date(order.scheduled_at!).toLocaleString("pt-BR")} · {order.order_number}</li>)}</ul> : <p>Nenhuma OS ativa agendada nesta lista.</p>}<p>A disponibilidade e possíveis conflitos são verificados ao confirmar.</p></details> : null}
            {selectedTechnician?.is_partner ? <div className="dispatch-partner-fields"><p>Dados do técnico parceiro</p><label className="dispatch-field" htmlFor="partner-whatsapp">WhatsApp para este atendimento<input id="partner-whatsapp" required value={partnerWhatsapp} onChange={(event) => setPartnerWhatsapp(event.target.value)} inputMode="tel" placeholder="+55 (11) 99999-9999" /><small>Informe o número que receberá esta mensagem.</small></label><label className="dispatch-field" htmlFor="partner-order-number">Número da OS do parceiro <span>(opcional)</span><input id="partner-order-number" value={partnerOrderNumber} onChange={(event) => setPartnerOrderNumber(event.target.value)} placeholder="Ex.: ABC-000123" /></label></div> : null}
            {selected && !options.length ? <p role="alert" className="dispatch-no-technicians">Nenhum técnico elegível para esta organização. {allSelectedOrganizationTechnicians.length ? "Os técnicos cadastrados estão indisponíveis." : "Cadastre um técnico nesta organização."} <Link href="/portal/technicians">Abrir técnicos</Link></p> : null}
            {selectedTechnician ? <div className="dispatch-date-time">
              <label className="dispatch-field" htmlFor="dispatch-date"><span>4. Data</span><input id="dispatch-date" required type="date" value={scheduledDate} onChange={(event) => { setScheduledDate(event.target.value); setShift(""); }} /></label>
              {scheduledDate ? <label className="dispatch-field" htmlFor="dispatch-shift"><span>5. Horário</span><select id="dispatch-shift" required value={shift} onChange={(event) => setShift(event.target.value)}><option value="">Selecione o período</option>{Object.entries(shiftWindows).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label> : null}
            </div> : null}
            {selectedTechnician && scheduledDate && shift ? <p className="dispatch-final-review">Visita para <strong>{selectedTechnician.full_name}</strong> · <strong>{new Date(`${scheduledDate}T12:00:00`).toLocaleDateString("pt-BR")}</strong> · <strong>{shiftWindows[shift]?.label}</strong></p> : null}
            <button type="submit" disabled={submitting || !selectedTechnician || !scheduledDate || !shift || (selectedTechnician.is_partner && !partnerWhatsapp)} className="dispatch-confirm-button oneit-action oneit-action--primary">{submitting ? "Salvando agendamento…" : "Confirmar agendamento"}</button>
          </form>}
        </div>}
      </aside>
    </div>

    <section className="dispatch-active-orders"><div><h2>Visitas agendadas e em campo</h2><Link href="/portal/routes" className="dispatch-secondary-link oneit-action oneit-action--secondary">Ver rotas</Link></div>{active.length ? <ul>{active.slice(0, 30).map((order) => { const ticket = tickets.find((item) => item.id === order.ticket_id); const technician = techniciansById.get(order.technician_id ?? ""); const detailHref = `/portal/tickets/${order.ticket_id}?orderId=${encodeURIComponent(order.id)}&from=field-service`; return <li key={order.id}><span><Link href={detailHref}>{order.order_number}</Link> · {ticket?.title ?? "Chamado associado"}<small>{technician?.full_name ?? "Técnico não identificado"} · {statusLabel[order.status] ?? order.status}</small></span><span><Link href={detailHref} className="oneit-action oneit-action--secondary">Abrir OS</Link><button type="button" className="oneit-action oneit-action--secondary" onClick={() => void resendOrder(order)} disabled={resendingOrderId === order.id}>{resendingOrderId === order.id ? "Preparando…" : "Reenviar pelo WhatsApp"}</button></span></li>; })}</ul> : <p>Nenhuma visita agendada ou em campo agora.</p>}</section>
    <ScheduledOrderManagement orders={active} tickets={tickets} technicians={technicians} />
  </div>;
}

function Metric({ label, count }: { label: string; count: number }) { return <div className="dispatch-metric"><span>{label}</span><strong>{count}</strong></div>; }

function formatLocationAddress(location: Location | undefined) {
  if (!location) return "Endereço não informado";
  const street = [location.street, location.street_number, location.complement, location.district].filter(Boolean).join(", ");
  const city = [location.city, location.state_code].filter(Boolean).join(" / ");
  const postalCode = location.postal_code ? `CEP ${location.postal_code}` : "";
  return [street, city, postalCode].filter(Boolean).join(" · ") || "Endereço não informado";
}
