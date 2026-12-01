export type WhatsAppMessageInput = {
  technicianName: string;
  ticketNumber: string;
  orderNumber: string;
  customer?: string | null;
  unit?: string | null;
  address?: string | null;
  scheduledAt: string;
  description: string;
  accessUrl: string;
};

export function buildWhatsAppMessage(input: WhatsAppMessageInput): string {
  return [
    "ONEIT · ATENDIMENTO DE CAMPO",
    "",
    `Técnico: ${input.technicianName}`,
    `Chamado: ${input.ticketNumber}`,
    `OS: ${input.orderNumber}`,
    ...(input.customer ? [`Cliente: ${input.customer}`] : []),
    ...(input.unit ? [`Unidade: ${input.unit}`] : []),
    `Endereço: ${input.address || "Não informado"}`,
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
