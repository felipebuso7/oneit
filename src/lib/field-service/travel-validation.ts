export type TravelReviewInput = {
  originAddress?: string | null;
  destinationAddress?: string | null;
  travelStartedAt?: string | null;
  checkedInAt?: string | null;
  oneWayKm?: number | string | null;
  routeStatus?: string | null;
  manualReason?: string | null;
};

export function parseDistanceKm(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const normalized = String(value).trim().replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function isPlaceholderAddress(value: unknown): boolean {
  const normalized = String(value ?? "").trim().toLocaleLowerCase("pt-BR");
  return !normalized || normalized.includes("endereço não disponível") || normalized.includes("endereco nao disponivel") || normalized === "não informado" || normalized === "nao informado";
}

export function validateTravelReview(input: TravelReviewInput): string[] {
  const errors: string[] = [];
  if (isPlaceholderAddress(input.originAddress)) errors.push("ORIGIN_ADDRESS_REQUIRED");
  if (isPlaceholderAddress(input.destinationAddress)) errors.push("DESTINATION_ADDRESS_REQUIRED");
  if (!input.travelStartedAt || !Number.isFinite(Date.parse(input.travelStartedAt))) errors.push("TRAVEL_STARTED_AT_REQUIRED");
  if (!input.checkedInAt || !Number.isFinite(Date.parse(input.checkedInAt))) errors.push("CHECKED_IN_AT_REQUIRED");
  const distance = parseDistanceKm(input.oneWayKm);
  if (distance === null) errors.push("ONE_WAY_DISTANCE_REQUIRED");
  if (input.routeStatus !== "CALCULATED" && input.routeStatus !== "MANUALLY_CONFIRMED") errors.push("ROUTE_CONFIRMATION_REQUIRED");
  if (input.routeStatus === "MANUALLY_CONFIRMED" && String(input.manualReason ?? "").trim().length < 3) errors.push("MANUAL_REASON_REQUIRED");
  return errors;
}
