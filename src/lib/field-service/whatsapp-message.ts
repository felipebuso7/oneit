export type WhatsAppMessageInput = {
  technicianName: string;
  ticketNumber: string;
  orderNumber: string;
  partnerOrderNumber?: string | null;
  customer?: string | null;
  unit?: string | null;
  requesterName?: string | null;
  requesterPhone?: string | null;
  address?: string | null;
  scheduledAt: string;
  description: string;
  accessUrl: string;
};

export function buildWhatsAppMessage(input: WhatsAppMessageInput): string {
  const requesterLines = input.requesterName || input.requesterPhone
    ? ["", "SOLICITANTE", ...(input.requesterName ? [`Nome: ${input.requesterName}`] : []), ...(input.requesterPhone ? [`Contato: ${input.requesterPhone}`] : [])]
    : [];
  return [
    "ONEIT · ATENDIMENTO DE CAMPO",
    "",
    `Técnico: ${input.technicianName}`,
    `Chamado: ${input.ticketNumber}`,
    `OS: ${input.orderNumber}`,
    ...(input.partnerOrderNumber ? [`OS do técnico parceiro: ${input.partnerOrderNumber}`] : []),
    ...(input.customer ? [`Cliente: ${input.customer}`] : []),
    ...(input.unit ? [`Unidade: ${input.unit}`] : []),
    ...requesterLines,
    ...(input.address ? [`Endereço: ${input.address}`] : []),
    `Agendamento: ${new Date(input.scheduledAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    "",
    `Serviço: ${input.description}`,
    "",
    `*ABRIR ATENDIMENTO*\n${input.accessUrl}`,
    "Mensagem preparada pelo OneIT. Confirme o envio diretamente no WhatsApp.",
  ].join("\n");
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
