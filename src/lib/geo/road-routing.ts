import { validCoordinates, type Coordinates } from "./distance";

export type RoadRouteResult = { distanceMeters: number; provider: string; profile: string };

/** Server-side OSRM adapter. It never falls back to geodesic distance. */
export async function calculateRoadDistance(from: Coordinates, to: Coordinates, options?: { baseUrl?: string; timeoutMs?: number }): Promise<RoadRouteResult | null> {
  if (!validCoordinates(from) || !validCoordinates(to)) return null;
  const baseUrl = (options?.baseUrl ?? process.env.OSRM_BASE_URL ?? "").replace(/\/$/, "");
  if (!baseUrl) return null;
  const profile = "driving";
  const url = `${baseUrl}/route/v1/${profile}/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=false&alternatives=false&steps=false`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 8000);
  try {
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: controller.signal, cache: "no-store" });
    if (!response.ok) return null;
    const payload = await response.json() as { code?: string; routes?: Array<{ distance?: number }> };
    const distanceMeters = payload.code === "Ok" ? payload.routes?.[0]?.distance : undefined;
    return typeof distanceMeters === "number" && Number.isFinite(distanceMeters) && distanceMeters >= 0
      ? { distanceMeters, provider: "OSRM", profile }
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Contractual estimate: the return leg mirrors the confirmed outbound road route. */
export function estimateRoadRoundTrip(distanceMeters: number) {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return null;
  return { outboundMeters: distanceMeters, estimatedReturnMeters: distanceMeters, estimatedTotalMeters: distanceMeters * 2 };
}
