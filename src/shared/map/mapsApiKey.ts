export function getGoogleMapsApiKey(): string | undefined {
  const raw = (import.meta as { env?: { VITE_GOOGLE_MAPS_API_KEY?: string } })
    .env?.VITE_GOOGLE_MAPS_API_KEY;
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  return trimmed.length > 0 ? trimmed : undefined;
}
