export type BillingMaterial = { code?: string; description: string; quantity: number; unitPrice: number };
export type BillingOtherItem = { code?: string; description: string; quantity: number; unitPrice: number };
export type BillingOrder = { id: string; ticket: string; title: string; company?: string; department?: string; technician?: string; externalOs?: string; completedAt?: string; state?: string; administrativeStatus?: string; lpuCode?: string; lpuDescription?: string; servicePrice: number; overtimePrice?: number; distanceOneWayKm?: number | null; distanceReturnKm?: number | null; distanceFranchiseKm?: number | null; distanceUnitPrice?: number | null; materials?: BillingMaterial[]; otherItems?: BillingOtherItem[] };
export type BillingLine = { orderId: string; ticket: string; externalOs?: string; company: string; department: string; technician: string; code?: string; description: string; kind: "SERVICE" | "MATERIAL" | "TRAVEL" | "OVERTIME" | "OTHER"; quantity: number; unitPrice: number; total: number };
export type BillingExclusion = { orderId: string; ticket: string; reason: "OUTSIDE_COMPETENCE" | "NOT_COMPLETED" | "NOT_VALIDATED" | "NO_PRICING" };
export type BillingSummary = { competence: string; orders: BillingOrder[]; excluded: BillingExclusion[]; lines: BillingLine[]; macro: Array<{ code?: string; description: string; kind: BillingLine["kind"]; orders: number; quantity: number; total: number }>; serviceTotal: number; materialTotal: number; distanceTotal: number; extraKm: number; distanceExtraTotal: number; overtimeTotal: number; otherTotal: number; total: number };

const cents = (value: number) => Math.round((Number.isFinite(value) ? value : 0) * 100);
const money = (value: number) => cents(value) / 100;

export function buildBillingSummary(competence: string, source: BillingOrder[]): BillingSummary {
  const excluded: BillingExclusion[] = [];
  const orders = source.filter((order) => {
    if (!order.completedAt?.startsWith(competence)) { excluded.push({ orderId: order.id, ticket: order.ticket, reason: "OUTSIDE_COMPETENCE" }); return false; }
    if (order.state && order.state !== "Concluído") { excluded.push({ orderId: order.id, ticket: order.ticket, reason: "NOT_COMPLETED" }); return false; }
    if (order.administrativeStatus && !["CLOSED", "CONCLUDED", "VALIDATED"].includes(order.administrativeStatus)) { excluded.push({ orderId: order.id, ticket: order.ticket, reason: "NOT_VALIDATED" }); return false; }
    const hasMaterials = (order.materials ?? []).some((item) => item.quantity > 0 && item.unitPrice > 0);
    const hasOtherItems = (order.otherItems ?? []).some((item) => item.quantity > 0 && item.unitPrice >= 0);
    const hasOvertime = Number(order.overtimePrice) > 0;
    const hasTravel = Number(order.distanceUnitPrice) > 0 && Number(order.distanceOneWayKm) >= 0 && Number(order.distanceReturnKm) >= 0;
    if (!(order.servicePrice > 0) && !hasMaterials && !hasOtherItems && !hasOvertime && !hasTravel) { excluded.push({ orderId: order.id, ticket: order.ticket, reason: "NO_PRICING" }); return false; }
    return true;
  });
  const lines: BillingLine[] = [];
  orders.forEach((order) => {
    const context = { orderId: order.id, ticket: order.ticket, externalOs: order.externalOs, company: order.company ?? "", department: order.department ?? "", technician: order.technician ?? "" };
    if (order.servicePrice > 0) lines.push({ ...context, code: order.lpuCode, description: order.lpuDescription || order.lpuCode || "Serviço de campo", kind: "SERVICE", quantity: 1, unitPrice: money(order.servicePrice), total: money(order.servicePrice) });
    if (Number(order.overtimePrice) > 0) lines.push({ ...context, code: "HORA_EXTRA", description: "Hora extra da visita", kind: "OVERTIME", quantity: 1, unitPrice: money(Number(order.overtimePrice)), total: money(Number(order.overtimePrice)) });
    const oneWay = Number.isFinite(Number(order.distanceOneWayKm)) && Number(order.distanceOneWayKm) >= 0 ? Number(order.distanceOneWayKm) : null;
    const returnKm = Number.isFinite(Number(order.distanceReturnKm)) && Number(order.distanceReturnKm) >= 0 ? Number(order.distanceReturnKm) : null;
    const franchise = Number.isFinite(Number(order.distanceFranchiseKm)) && Number(order.distanceFranchiseKm) >= 0 ? Number(order.distanceFranchiseKm) : 50;
    const distanceUnitPrice = Number.isFinite(Number(order.distanceUnitPrice)) && Number(order.distanceUnitPrice) >= 0 ? Number(order.distanceUnitPrice) : 0;
    if (oneWay !== null && returnKm !== null) {
      const totalKm = money(oneWay + returnKm);
      const extraKm = Math.max(0, totalKm - franchise);
      if (extraKm > 0) lines.push({ ...context, code: "KM_EXTRA", description: "Quilometragem excedente", kind: "TRAVEL", quantity: money(extraKm), unitPrice: money(distanceUnitPrice), total: money(extraKm * distanceUnitPrice) });
    }
    (order.materials ?? []).filter((item) => item.quantity > 0 && item.unitPrice > 0).forEach((item) => lines.push({ ...context, code: item.code, description: item.description, kind: "MATERIAL", quantity: item.quantity, unitPrice: money(item.unitPrice), total: money(item.quantity * item.unitPrice) }));
    (order.otherItems ?? []).filter((item) => item.quantity > 0 && item.unitPrice >= 0).forEach((item) => lines.push({ ...context, code: item.code, description: item.description, kind: "OTHER", quantity: item.quantity, unitPrice: money(item.unitPrice), total: money(item.quantity * item.unitPrice) }));
  });
  const macroMap = new Map<string, BillingSummary["macro"][number]>();
  lines.forEach((line) => { const key = `${line.kind}:${line.code ?? line.description}`; const current = macroMap.get(key) ?? { code: line.code, description: line.description, kind: line.kind, orders: 0, quantity: 0, total: 0 }; current.orders += 1; current.quantity = money(current.quantity + line.quantity); current.total = money(current.total + line.total); macroMap.set(key, current); });
  const serviceTotal = money(lines.filter((line) => line.kind === "SERVICE").reduce((sum, line) => sum + line.total, 0));
  const materialTotal = money(lines.filter((line) => line.kind === "MATERIAL").reduce((sum, line) => sum + line.total, 0));
  const distanceLines = lines.filter((line) => line.kind === "TRAVEL");
  const overtimeTotal = money(lines.filter((line) => line.kind === "OVERTIME").reduce((sum, line) => sum + line.total, 0));
  const otherTotal = money(lines.filter((line) => line.kind === "OTHER").reduce((sum, line) => sum + line.total, 0));
  const distanceTotal = money(orders.reduce((sum, order) => sum + (Number(order.distanceOneWayKm) || 0) + (Number(order.distanceReturnKm) || 0), 0));
  const extraKm = money(distanceLines.reduce((sum, line) => sum + line.quantity, 0));
  const distanceExtraTotal = money(distanceLines.reduce((sum, line) => sum + line.total, 0));
  return { competence, orders, excluded, lines, macro: [...macroMap.values()], serviceTotal, materialTotal, distanceTotal, extraKm, distanceExtraTotal, overtimeTotal, otherTotal, total: money(serviceTotal + materialTotal + distanceExtraTotal + overtimeTotal + otherTotal) };
}

export function billingCsv(summary: BillingSummary): string {
  const kindLabel: Record<BillingLine["kind"], string> = { SERVICE: "Serviço", MATERIAL: "Material", TRAVEL: "Deslocamento", OVERTIME: "Hora extra", OTHER: "Outro" };
  const rows = [["Competência", "OS", "Chamado", "Empresa", "Polo", "Técnico", "Tipo", "Código", "Item", "Quantidade", "Preço unitário", "Total"], ...summary.lines.map((line) => [summary.competence, line.externalOs ?? line.orderId, line.ticket, line.company, line.department, line.technician, kindLabel[line.kind], line.code ?? "", line.description, line.quantity, line.unitPrice.toFixed(2), line.total.toFixed(2)])];
  return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(";")).join("\n");
}
