export type ReverseGeocodeResult = { provider: "Nominatim"; displayName: string; address: Record<string, string> };

export async function reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const endpoint = (process.env.REVERSE_GEOCODE_URL || "https://nominatim.openstreetmap.org/reverse").replace(/\/$/, "");
  const url = `${endpoint}?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "OneIT/1.0 (field-service)" }, cache: "no-store", signal: controller.signal });
    if (!response.ok) return null;
    const payload = await response.json() as { display_name?: string; address?: Record<string, string> };
    if (!payload.display_name) return null;
    return { provider: "Nominatim", displayName: payload.display_name, address: payload.address ?? {} };
  } catch { return null; } finally { clearTimeout(timeout); }
}
