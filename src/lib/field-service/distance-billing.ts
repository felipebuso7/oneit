export type DistanceMethod = "ROAD_ROUTING" | "STRAIGHT_LINE" | "PENDING";

export type DistanceCalculation = {
  oneWayKm: number | null;
  returnKm: number | null;
  billableKm: number | null;
  method: DistanceMethod;
  provider: string | null;
  status: "CALCULATED" | "PENDING_PROVIDER" | "NOT_BILLABLE";
};

/**
 * Converte somente uma distância rodoviária confirmada em distância faturável.
 * Distância geodésica/linha reta é informativa e nunca pode virar cobrança.
 */
export function buildDistanceBilling(input: {
  oneWayKm: number | null | undefined;
  method: DistanceMethod;
  provider?: string | null;
  returnMultiplier?: number;
}): DistanceCalculation {
  const oneWayKm = Number.isFinite(input.oneWayKm) && Number(input.oneWayKm) >= 0 ? Number(input.oneWayKm) : null;
  const multiplier = Number.isFinite(input.returnMultiplier) && Number(input.returnMultiplier) > 0 ? Number(input.returnMultiplier) : 1;
  if (input.method !== "ROAD_ROUTING" || oneWayKm === null) {
    return { oneWayKm, returnKm: null, billableKm: null, method: oneWayKm === null ? "PENDING" : input.method, provider: input.provider ?? null, status: oneWayKm === null ? "PENDING_PROVIDER" : "NOT_BILLABLE" };
  }
  const returnKm = Math.round(oneWayKm * multiplier * 1000) / 1000;
  return { oneWayKm, returnKm, billableKm: Math.round((oneWayKm + returnKm) * 1000) / 1000, method: "ROAD_ROUTING", provider: input.provider ?? null, status: "CALCULATED" };
}
